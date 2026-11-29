import { describe, expect, it } from 'vitest';
import { chordSet, noteSet, snapSafePitch, trainingSet, VIBES } from './theory';

describe('chordSet', () => {
  it('gives 16 voiced, non-diminished chords', () => {
    for (const [tonic, scale] of [['C', 'ionian'], ['A', 'aeolian'], ['D', 'dorian']]) {
      const set = chordSet(tonic, scale);
      expect(set).toHaveLength(16);
      for (const c of set) {
        expect(c.midi.length).toBeGreaterThanOrEqual(3);
        expect(c.symbol).not.toMatch(/dim|m7b5/);
      }
    }
  });
  it('starts C major with C', () => {
    expect(chordSet('C', 'ionian')[0].symbol).toBe('C');
    expect(chordSet('C', 'ionian')[0].label).toBe('I');
  });
});

describe('noteSet', () => {
  it('walks the scale upward', () => {
    const n = noteSet('C', 'ionian', 2).map((x) => x.midi);
    expect(n.slice(0, 8)).toEqual([36, 38, 40, 41, 43, 45, 47, 48]);
    expect(n).toHaveLength(16);
  });
});

describe('training wheels', () => {
  it('every vibe yields 16 chords', () => {
    for (const v of VIBES) expect(trainingSet(v)).toHaveLength(16);
  });
  it('snaps pitch to octaves and fifths', () => {
    expect(snapSafePitch(3)).toBe(0);
    expect(snapSafePitch(6)).toBe(7);
    expect(snapSafePitch(-9)).toBe(-12);
  });
});
