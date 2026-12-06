// Default kits and per-kit pad content (labels + buffers).
import { sliceChop } from './audio/chops';
import { drumPadChokes, drumPadNames, drumPadSidechain, instrumentOctave, instrumentSustain, renderDrumKit, renderInstrumentPads } from './audio/synth';
import { guitarVoicing, isGuitar, powerChord } from './audio/guitar';
import { Chord, Note } from 'tonal';
import { chordSet, noteSet } from './theory';
import type { Chop, DrumKit, DrumKitId, InstrumentId, Kit, MelodicKit, PadSettings, ProjectKey, UserKit } from './types';
import { defaultPad } from './types';

export const uid = () => Math.random().toString(36).slice(2, 10);

const pads16 = (f: (i: number) => Partial<PadSettings> = () => ({})): PadSettings[] =>
  Array.from({ length: 16 }, (_, i) => ({ ...defaultPad(), ...f(i) }));

export function drumKit(source: DrumKitId, name: string): DrumKit {
  const chokes = drumPadChokes(source), sc = drumPadSidechain(source);
  return { id: uid(), kind: 'drums', name, source, pads: pads16((i) => ({ choke: chokes[i], sidechain: sc[i] })) };
}

export function melodicKit(instrument: InstrumentId, name: string, mode: 'chord' | 'note' = 'chord'): MelodicKit {
  return { id: uid(), kind: 'melodic', name, instrument, mode, pads: pads16(() => ({ mode: instrumentSustain(instrument) === 'oneshot' ? 'oneshot' : 'hold' })) };
}

export function userKit(name = 'My chops'): UserKit {
  return { id: uid(), kind: 'user', name, pads: pads16(), padChops: Array(16).fill(null) };
}

export function defaultKits(): Kit[] {
  return [
    drumKit('synth-808', '808 Drums'),
    drumKit('synth-acoustic', 'Studio Drums'),
    melodicKit('keys', 'Keys (chords)', 'chord'),
    melodicKit('pad', 'Pad (chords)', 'chord'),
    melodicKit('strings', 'Strings (chords)', 'chord'),
    melodicKit('organ', 'Organ (chords)', 'chord'),
    melodicKit('supersaw', 'Supersaw (chords)', 'chord'),
    melodicKit('guitar', 'Electric guitar (chords)', 'chord'),
    { ...melodicKit('guitar-crunch', 'Crunch guitar (power chords)', 'chord'), guitar: { power: true } },
    melodicKit('guitar-lead', 'Lead guitar (notes)', 'note'),
    melodicKit('lead', 'Lead (notes)', 'note'),
    melodicKit('bass', 'Bass (notes)', 'note'),
    melodicKit('pluck', 'Pluck (notes)', 'note'),
    userKit(),
  ];
}

/** What each pad of a melodic kit plays, in the project key. */
export function melodicContent(kit: MelodicKit, key: ProjectKey): { label: string; notes: number[] }[] {
  if (kit.mode === 'chord') {
    const chords = chordSet(key.tonic, key.scale);
    // guitars play six-string shapes rather than the keyboard voicing
    if (isGuitar(kit.instrument)) {
      if (kit.guitar?.power) return chords.map(powerPad);
      return chords.map((c) => ({ label: c.label, notes: guitarVoicing(c.symbol) }));
    }
    const shift = kit.instrument === 'bass' ? -12 : 0;
    return chords.map((c) => ({ label: c.label, notes: c.midi.map((m) => m + shift) }));
  }
  return noteSet(key.tonic, key.scale, instrumentOctave(kit.instrument)).map((n) => ({ label: n.label, notes: [n.midi] }));
}

/**
 * A chord pad as a power chord. Pads keep their scale degree (so chord hints still fit): the
 * plain-triad pads play it on the low strings, the colour pads (7, add9, sus) an octave up.
 */
function powerPad(c: { label: string; symbol: string }): { label: string; notes: number[] } {
  const g = Chord.get(c.symbol);
  const pc = Note.chroma(g.tonic ?? g.notes[0] ?? 'C') ?? 0;
  const numeral = (c.label.match(/^[ivIV]+/)?.[0] ?? c.label).toUpperCase();
  const high = numeral.length !== c.label.length;
  return { label: `${numeral}5${high ? '↑' : ''}`, notes: powerChord(pc).map((m) => m + (high ? 12 : 0)) };
}

export function padLabels(kit: Kit, chops: Chop[], key: ProjectKey): string[] {
  if (kit.kind === 'drums') return drumPadNames(kit.source);
  if (kit.kind === 'melodic') return melodicContent(kit, key).map((c) => c.label);
  return kit.padChops.map((id, i) => (id ? `chop ${chops.findIndex((c) => c.id === id) + 1}` : `·${i + 1}`));
}

/** Content signature: buffers only need re-rendering when this changes. */
export function kitSignature(kit: Kit, chops: Chop[], key: ProjectKey): string {
  if (kit.kind === 'drums') return kit.source;
  if (kit.kind === 'melodic') return JSON.stringify([kit.instrument, key.tonic, key.scale, kit.mode, kit.guitar ?? null]);
  return JSON.stringify(kit.padChops.map((id) => chops.find((c) => c.id === id) ?? null));
}

const drumCache = new Map<DrumKitId, Promise<AudioBuffer[]>>();

export async function renderKit(
  ctx: BaseAudioContext,
  kit: Kit,
  chops: Chop[],
  samples: Map<string, AudioBuffer>,
  key: ProjectKey,
): Promise<(AudioBuffer | null)[]> {
  if (kit.kind === 'drums') {
    if (!drumCache.has(kit.source)) drumCache.set(kit.source, renderDrumKit(kit.source));
    return drumCache.get(kit.source)!;
  }
  if (kit.kind === 'melodic') return renderInstrumentPads(kit.instrument, melodicContent(kit, key).map((c) => c.notes), { palmMute: kit.guitar?.palmMute });
  return kit.padChops.map((id) => {
    const chop = chops.find((c) => c.id === id);
    const src = chop && samples.get(chop.sampleId);
    return chop && src ? sliceChop(ctx, src, chop) : null;
  });
}
