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

/** Scale degree (0-based) of each chord-mode pad. */
export const CHORD_PAD_DEGREES: readonly number[] = LAYOUT.map((s) => s.degree);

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
