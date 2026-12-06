// Starter grooves: built-in patterns that drop in as a new layer, so a jam never starts from silence.
// They only use built-in kits (ADR 0007). Drum hits name their pad; melodic hits use pad indices,
// which are relative to the kit's key (chord pads are scale degrees, see theory.ts LAYOUT).
import { drumPadNames } from './audio/synth';
import { drumKit, melodicKit, uid } from './kits';
import { currentScene, store, toast, updateProject, updateScene } from './store';
import type { DrumKitId, GridIndex, InstrumentId, Kit, Layer, MelodicMode, PadEvent, Project } from './types';

export type GrooveKit =
  | { kind: 'drums'; source: DrumKitId }
  | { kind: 'melodic'; instrument: InstrumentId; mode: MelodicMode };

export interface GroovePart {
  kit: GrooveKit;
  grid: GridIndex;
  /** [pad (drum pad name or melodic pad index), steps (16ths from start), length in 16ths (hold pads)] */
  hits: [pad: string | number, steps: number[], len?: number][];
}

export interface Groove {
  id: string;
  name: string;
  /** suggested tempo */
  bpm: number;
  bars: 1 | 2 | 4;
  parts: GroovePart[];
}

const every = (from: number, step: number, bars: number) => Array.from({ length: Math.ceil((bars * 16 - from) / step) }, (_, i) => from + i * step);

const D808: GrooveKit = { kind: 'drums', source: 'synth-808' };
const ACOUSTIC: GrooveKit = { kind: 'drums', source: 'synth-acoustic' };

export const GROOVES: Groove[] = [
  {
    id: 'four-floor', name: 'Four on the floor', bpm: 124, bars: 1,
    parts: [{ kit: D808, grid: 0, hits: [['Kick', [0, 4, 8, 12]], ['Clap', [4, 12]], ['Closed hat', [2, 6, 10]], ['Open hat', [14]]] }],
  },
  {
    id: 'boom-bap', name: 'Boom bap', bpm: 90, bars: 2,
    parts: [{
      kit: ACOUSTIC, grid: 0, hits: [
        ['Kick', [0, 7, 10, 16, 26, 27]], ['Snare', [4, 12, 20, 28]], ['Closed hat', every(0, 2, 2)], ['Snare ghost', [15, 31]],
      ],
    }],
  },
  {
    id: 'trap', name: 'Trap', bpm: 140, bars: 2,
    parts: [{
      kit: D808, grid: 0, hits: [
        ['Kick', [0, 11, 16, 19, 27]], ['Clap', [8, 24]],
        ['Closed hat', [...every(0, 2, 2).filter((s) => s < 28), 28, 29, 30, 31]],
        ['Sub drop', [0, 16], 6],
      ],
    }],
  },
  {
    id: 'lofi', name: 'Lo-fi', bpm: 80, bars: 2,
    parts: [{
      kit: ACOUSTIC, grid: 0, hits: [
        ['Kick', [0, 10, 16, 23, 26]], ['Rim', [4, 12, 20, 28]], ['Closed hat', every(0, 2, 2).filter((s) => s % 8 !== 6)], ['Pedal hat', [6, 14, 22, 30]], ['Shaker', every(1, 2, 2)],
      ],
    }],
  },
  {
    id: 'chords-bass', name: 'Chords + bass (i–VI–iv–v)', bpm: 90, bars: 4,
    parts: [
      // chord pads: 0 = i, 1 = VI, 4 = iv, 8 = v (theory.ts LAYOUT)
      { kit: { kind: 'melodic', instrument: 'keys', mode: 'chord' }, grid: 1, hits: [[0, [0, 6, 10]], [1, [16, 22, 26]], [4, [32, 38, 42]], [8, [48, 54, 58]]] },
      // bass note pads are scale degrees: 0 = root, 5 = sixth, 3 = fourth, 4 = fifth
      { kit: { kind: 'melodic', instrument: 'bass', mode: 'note' }, grid: 1, hits: [[0, [0, 10], 6], [5, [16, 26], 6], [3, [32, 42], 6], [4, [48, 58], 6]] },
    ],
  },
];

/** Pad index for a hit: drum pad by name, melodic pad by index. Throws on an unknown drum pad. */
export function padIndex(kit: GrooveKit, pad: string | number): number {
  if (typeof pad === 'number') return pad;
  if (kit.kind !== 'drums') throw new Error(`Named pad "${pad}" on a melodic kit`);
  const i = drumPadNames(kit.source).indexOf(pad);
  if (i < 0) throw new Error(`No pad "${pad}" in ${kit.source}`);
  return i;
}

const matches = (k: Kit, g: GrooveKit) =>
  g.kind === 'drums' ? k.kind === 'drums' && k.source === g.source
    : k.kind === 'melodic' && k.instrument === g.instrument && k.mode === g.mode;

const KIT_NAMES: Record<string, string> = { 'synth-808': '808 Drums', 'synth-acoustic': 'Studio Drums' };

function newKitFor(g: GrooveKit): Kit {
  if (g.kind === 'drums') return drumKit(g.source, KIT_NAMES[g.source] ?? g.source);
  return melodicKit(g.instrument, `${g.instrument[0].toUpperCase()}${g.instrument.slice(1)} (${g.mode === 'chord' ? 'chords' : 'notes'})`, 'A', 'aeolian', g.mode);
}

/**
 * The layer a groove becomes inside a scene `loopBeats` long, plus any built-in kits the
 * project is missing. The pattern repeats to fill a longer scene and is cut to a shorter one.
 */
export function grooveLayer(groove: Groove, project: Project, loopBeats: number): { layer: Layer; addKits: Kit[] } {
  const addKits: Kit[] = [];
  const events: PadEvent[] = [];
  const gBeats = groove.bars * 4;
  for (const part of groove.parts) {
    let kit = [...project.kits, ...addKits].find((k) => matches(k, part.kit));
    if (!kit) { kit = newKitFor(part.kit); addKits.push(kit); }
    for (const [pad, steps, len] of part.hits) {
      const p = padIndex(part.kit, pad);
      for (let rep = 0; rep * gBeats < loopBeats; rep++) {
        for (const s of steps) {
          const time = rep * gBeats + s / 4;
          if (time < loopBeats) events.push({ grid: part.grid, kitId: kit.id, pad: p, time, dur: (len ?? 1) / 4 });
        }
      }
    }
  }
  events.sort((a, b) => a.time - b.time);
  const layer: Layer = { id: uid(), name: `Starter · ${groove.name}`, events, muted: false, solo: false, volume: 1, quantize: 16, starter: groove.id };
  return { layer, addKits };
}

/** Add a starter groove to the current scene as a new layer. */
export function insertGroove(id: string) {
  const groove = GROOVES.find((g) => g.id === id);
  if (!groove) return;
  const s = store.get();
  const sc = currentScene(s);
  const L = sc.bars * 4;
  const { layer, addKits } = grooveLayer(groove, s.project, L);
  if (addKits.length) updateProject((p) => ({ ...p, kits: [...p.kits, ...addKits] }));
  updateScene(sc.id, (x) => ({ ...x, layers: [...x.layers, layer], redo: [] }));
  const cut = groove.bars * 4 > L ? ` (first ${sc.bars} bar${sc.bars > 1 ? 's' : ''} of ${groove.bars})` : '';
  toast(`Added ${groove.name}${cut} · try ${groove.bpm} BPM`);
}
