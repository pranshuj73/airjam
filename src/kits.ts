// Default kits and per-kit pad content (labels + buffers).
import { sliceChop } from './audio/chops';
import { drumPadChokes, drumPadNames, drumPadSidechain, instrumentOctave, instrumentSustain, renderDrumKit, renderInstrumentPads } from './audio/synth';
import { chordSet, noteSet } from './theory';
import type { Chop, DrumKit, DrumKitId, InstrumentId, Kit, MelodicKit, PadSettings, UserKit } from './types';
import { defaultPad } from './types';

export const uid = () => Math.random().toString(36).slice(2, 10);

const pads16 = (f: (i: number) => Partial<PadSettings> = () => ({})): PadSettings[] =>
  Array.from({ length: 16 }, (_, i) => ({ ...defaultPad(), ...f(i) }));

export function drumKit(source: DrumKitId, name: string): DrumKit {
  const chokes = drumPadChokes(source), sc = drumPadSidechain(source);
  return { id: uid(), kind: 'drums', name, source, pads: pads16((i) => ({ choke: chokes[i], sidechain: sc[i] })) };
}

export function melodicKit(instrument: InstrumentId, name: string, tonic = 'C', scale = 'aeolian', mode: 'chord' | 'note' = 'chord'): MelodicKit {
  return { id: uid(), kind: 'melodic', name, instrument, tonic, scale, mode, pads: pads16(() => ({ mode: instrumentSustain(instrument) === 'oneshot' ? 'oneshot' : 'hold' })) };
}

export function userKit(name = 'My chops'): UserKit {
  return { id: uid(), kind: 'user', name, pads: pads16(), padChops: Array(16).fill(null) };
}

export function defaultKits(): Kit[] {
  return [
    drumKit('synth-808', '808 Drums'),
    drumKit('synth-acoustic', 'Studio Drums'),
    melodicKit('keys', 'Keys (chords)', 'A', 'aeolian', 'chord'),
    melodicKit('pad', 'Pad (chords)', 'A', 'aeolian', 'chord'),
    melodicKit('strings', 'Strings (chords)', 'A', 'aeolian', 'chord'),
    melodicKit('organ', 'Organ (chords)', 'A', 'aeolian', 'chord'),
    melodicKit('supersaw', 'Supersaw (chords)', 'A', 'aeolian', 'chord'),
    melodicKit('guitar', 'Electric guitar (chords)', 'A', 'aeolian', 'chord'),
    melodicKit('lead', 'Lead (notes)', 'A', 'aeolian', 'note'),
    melodicKit('bass', 'Bass (notes)', 'A', 'aeolian', 'note'),
    melodicKit('pluck', 'Pluck (notes)', 'A', 'aeolian', 'note'),
    userKit(),
  ];
}

/** What each pad of a melodic kit plays. */
export function melodicContent(kit: MelodicKit): { label: string; notes: number[] }[] {
  if (kit.mode === 'chord') {
    const shift = kit.instrument === 'bass' ? -12 : 0;
    return chordSet(kit.tonic, kit.scale).map((c) => ({ label: c.label, notes: c.midi.map((m) => m + shift) }));
  }
  return noteSet(kit.tonic, kit.scale, instrumentOctave(kit.instrument)).map((n) => ({ label: n.label, notes: [n.midi] }));
}

export function padLabels(kit: Kit, chops: Chop[]): string[] {
  if (kit.kind === 'drums') return drumPadNames(kit.source);
  if (kit.kind === 'melodic') return melodicContent(kit).map((c) => c.label);
  return kit.padChops.map((id, i) => (id ? `chop ${chops.findIndex((c) => c.id === id) + 1}` : `·${i + 1}`));
}

/** Content signature: buffers only need re-rendering when this changes. */
export function kitSignature(kit: Kit, chops: Chop[]): string {
  if (kit.kind === 'drums') return kit.source;
  if (kit.kind === 'melodic') return JSON.stringify([kit.instrument, kit.tonic, kit.scale, kit.mode]);
  return JSON.stringify(kit.padChops.map((id) => chops.find((c) => c.id === id) ?? null));
}

const drumCache = new Map<DrumKitId, Promise<AudioBuffer[]>>();

export async function renderKit(
  ctx: BaseAudioContext,
  kit: Kit,
  chops: Chop[],
  samples: Map<string, AudioBuffer>,
): Promise<(AudioBuffer | null)[]> {
  if (kit.kind === 'drums') {
    if (!drumCache.has(kit.source)) drumCache.set(kit.source, renderDrumKit(kit.source));
    return drumCache.get(kit.source)!;
  }
  if (kit.kind === 'melodic') return renderInstrumentPads(kit.instrument, melodicContent(kit).map((c) => c.notes));
  return kit.padChops.map((id) => {
    const chop = chops.find((c) => c.id === id);
    const src = chop && samples.get(chop.sampleId);
    return chop && src ? sliceChop(ctx, src, chop) : null;
  });
}
