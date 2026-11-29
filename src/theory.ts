// Chord and note sets for melodic kits (see docs/research/chord-set-rules.md).
import { Chord, Mode, Note, Voicing } from 'tonal';

export interface PadChord {
  label: string; // e.g. "vi" or "Am7"
  symbol: string; // tonal chord symbol
  midi: number[];
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

function roman(degree: number, symbol: string): string {
  const q = Chord.get(symbol).quality;
  const r = ROMAN[degree];
  return q === 'Minor' || q === 'Diminished' ? r.toLowerCase() : r;
}

interface Slot {
  degree: number; // 0-based scale degree
  kind: 'triad' | 'seventh' | 'add9' | 'sus4' | 'sus2';
}

// Rows grouped loosely by harmonic role: tonic / subdominant / dominant / colour.
const LAYOUT: Slot[] = [
  { degree: 0, kind: 'triad' }, { degree: 5, kind: 'triad' }, { degree: 2, kind: 'triad' }, { degree: 0, kind: 'add9' },
  { degree: 3, kind: 'triad' }, { degree: 1, kind: 'triad' }, { degree: 3, kind: 'seventh' }, { degree: 1, kind: 'seventh' },
  { degree: 4, kind: 'triad' }, { degree: 4, kind: 'seventh' }, { degree: 4, kind: 'sus4' }, { degree: 2, kind: 'seventh' },
  { degree: 0, kind: 'seventh' }, { degree: 5, kind: 'seventh' }, { degree: 3, kind: 'add9' }, { degree: 5, kind: 'sus2' },
];

function isDim(symbol: string) {
  const q = Chord.get(symbol).quality;
  return q === 'Diminished' || symbol.endsWith('m7b5') || symbol.endsWith('dim');
}

function symbolFor(tonic: string, scale: string, slot: Slot): string {
  const triads = Mode.triads(scale, tonic);
  const sevenths = Mode.seventhChords(scale, tonic);
  const root = Chord.get(triads[slot.degree]).tonic ?? tonic;
  let sym: string;
  switch (slot.kind) {
    case 'triad': sym = triads[slot.degree]; break;
    case 'seventh': sym = sevenths[slot.degree]; break;
    case 'add9': sym = (Chord.get(triads[slot.degree]).quality === 'Minor' ? root + 'madd9' : root + 'add9'); break;
    case 'sus4': sym = root + 'sus4'; break;
    case 'sus2': sym = root + 'sus2'; break;
  }
  // Diminished chords are excluded: substitute a sus2 on the same root.
  return isDim(sym) ? root + 'sus2' : sym;
}

/** Voice a list of chord symbols with minimal movement inside a fixed register. */
export function voice(symbols: string[], range: [string, string] = ['C3', 'C5']): number[][] {
  try {
    const v = Voicing.sequence(symbols, range);
    if (v.length === symbols.length && v.every((n) => n.length)) {
      return v.map((notes) => notes.map((n) => Note.midi(n) ?? 60));
    }
  } catch { /* fall through to naive voicing */ }
  return symbols.map((s) => Chord.get(s).notes.map((n, i) => (Note.midi(n + '4') ?? 60) - (i > 2 ? 12 : 0)));
}

/** The 16 diatonic chords of a melodic kit in chord mode. */
export function chordSet(tonic: string, scale: string): PadChord[] {
  const symbols = LAYOUT.map((s) => symbolFor(tonic, scale, s));
  const midi = voiceRows(symbols);
  return symbols.map((symbol, i) => ({
    symbol,
    label: `${roman(LAYOUT[i].degree, Mode.triads(scale, tonic)[LAYOUT[i].degree])}${suffix(LAYOUT[i].kind)}`,
    midi: midi[i],
  }));
}

function suffix(kind: Slot['kind']) {
  return kind === 'triad' ? '' : kind === 'seventh' ? '7' : kind;
}

/** Voice each 4-pad row as its own sequence so neighbouring pads move little. */
function voiceRows(symbols: string[]): number[][] {
  const out: number[][] = [];
  for (let r = 0; r < 4; r++) out.push(...voice(symbols.slice(r * 4, r * 4 + 4)));
  return out;
}

/** 16 scale notes for note mode, starting at the tonic in the given octave. */
export function noteSet(tonic: string, scale: string, octave: number): { label: string; midi: number }[] {
  const notes = Mode.notes(scale, tonic);
  const base = Note.midi(tonic + octave) ?? 48;
  const pcs = notes.map((n) => ((Note.chroma(n) ?? 0) - (Note.chroma(tonic) ?? 0) + 12) % 12);
  return Array.from({ length: 16 }, (_, i) => {
    const oct = Math.floor(i / pcs.length);
    const midi = base + oct * 12 + pcs[i % pcs.length];
    return { label: Note.pitchClass(Note.fromMidi(midi)) + (octave + oct), midi };
  });
}

// ---------- training wheels ----------

export interface Vibe {
  name: string;
  tonic: string;
  scale: string;
  bpm: number;
  /** progression as [degree, kind] using the same slot kinds */
  progression: Slot[];
}

const t = (degree: number, kind: Slot['kind'] = 'triad'): Slot => ({ degree, kind });

export const VIBES: Vibe[] = [
  { name: 'happy', tonic: 'C', scale: 'ionian', bpm: 110, progression: [t(0), t(4), t(5), t(3)] },
  { name: 'chill', tonic: 'F', scale: 'ionian', bpm: 85, progression: [t(1, 'seventh'), t(4, 'seventh'), t(0, 'seventh'), t(5, 'seventh')] },
  { name: 'dark', tonic: 'A', scale: 'aeolian', bpm: 95, progression: [t(0), t(5), t(2), t(6)] },
  { name: 'hype', tonic: 'E', scale: 'aeolian', bpm: 128, progression: [t(0), t(6), t(5), t(6)] },
  { name: 'dreamy', tonic: 'D', scale: 'lydian', bpm: 90, progression: [t(0, 'add9'), t(1), t(0, 'seventh'), t(1, 'seventh')] },
  { name: 'groovy', tonic: 'G', scale: 'mixolydian', bpm: 105, progression: [t(0), t(6), t(3), t(0, 'sus4')] },
];

/**
 * Training-wheels chord set: every pad is drawn from the vibe's progression and its
 * colour variants, so any combination sounds good.
 * Rows: progression triads · progression 7ths · progression add9/sus · progression up an octave.
 */
export function trainingSet(vibe: Vibe): PadChord[] {
  const prog = vibe.progression;
  const rows: Slot['kind'][][] = [
    prog.map((s) => s.kind),
    prog.map(() => 'seventh'),
    prog.map((_, i) => (i % 2 ? 'sus2' : 'add9')),
    prog.map((s) => s.kind),
  ];
  const symbols = rows.flatMap((kinds) => prog.map((s, i) => symbolFor(vibe.tonic, vibe.scale, { degree: s.degree, kind: kinds[i] })));
  const midi = voiceRows(symbols).map((m, i) => (i >= 12 ? m.map((n) => n + 12) : m));
  return symbols.map((symbol, i) => ({
    symbol,
    label: `${roman(prog[i % 4].degree, Mode.triads(vibe.scale, vibe.tonic)[prog[i % 4].degree])}${['', '7', i % 2 ? 'sus2' : 'add9', '↑'][Math.floor(i / 4)]}`,
    midi: midi[i],
  }));
}

/** Training wheels pitch: only octaves and fifths. */
export function snapSafePitch(semis: number): number {
  const allowed = [-12, -5, 0, 7, 12];
  return allowed.reduce((a, b) => (Math.abs(b - semis) < Math.abs(a - semis) ? b : a));
}
