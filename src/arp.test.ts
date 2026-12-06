import { describe, expect, it } from 'vitest';
import { activeArp, arpNote, arpSteps, stepsPerBeat } from './arp';
import type { Kit } from './types';

const C = [64, 60, 67]; // unsorted C major triad

describe('arpNote', () => {
  it('plays up, down and up-down from the lowest/highest note', () => {
    expect([0, 1, 2, 3].map((i) => arpNote(C, 'up', i))).toEqual([60, 64, 67, 60]);
    expect([0, 1, 2, 3].map((i) => arpNote(C, 'down', i))).toEqual([67, 64, 60, 67]);
    expect([0, 1, 2, 3, 4].map((i) => arpNote(C, 'updown', i))).toEqual([60, 64, 67, 64, 60]);
  });
  it('random only picks chord notes and repeats identically', () => {
    const a = Array.from({ length: 32 }, (_, i) => arpNote(C, 'random', i));
    expect(a.every((m) => C.includes(m))).toBe(true);
    expect(Array.from({ length: 32 }, (_, i) => arpNote(C, 'random', i))).toEqual(a);
    expect(new Set(a).size).toBeGreaterThan(1);
  });
});

describe('arpSteps', () => {
  const settings = { pattern: 'up' as const, rate: '16' as const };
  it('locks steps to the beat grid and starts on the next step', () => {
    // spb 0.5 → 1/16 step = 0.125; pressed at 0.2, held to 0.6
    const s = arpSteps({ notes: C, settings, start: 0.2, end: 0.6, origin: 0, spb: 0.5 });
    expect(s.map((x) => x.time)).toEqual([0.25, 0.375, 0.5]);
    expect(s.map((x) => x.midi)).toEqual([60, 64, 67]);
  });
  it('a slightly late press plays the step it meant, right away', () => {
    const s = arpSteps({ notes: C, settings, start: 0.26, end: 0.4, origin: 0, spb: 0.5, tolerance: 0.03 });
    expect(s[0]).toEqual({ time: 0.26, midi: 60 });
    expect(s[1].time).toBe(0.375);
  });
  it('supports eighth and triplet rates', () => {
    expect(stepsPerBeat('8')).toBe(2);
    expect(stepsPerBeat('8t')).toBe(3);
    expect(arpSteps({ notes: C, settings: { pattern: 'up', rate: '8t' }, start: 0, end: 1, origin: 0, spb: 1 })).toHaveLength(3);
  });
});

describe('activeArp', () => {
  const kit = (mode: 'chord' | 'note', on: boolean): Kit =>
    ({ id: 'k', kind: 'melodic', name: 'k', instrument: 'keys', mode, pads: [], arp: { on, pattern: 'up', rate: '16' } });
  it('is only active for chord-mode kits with the arp on', () => {
    expect(activeArp(kit('chord', true))).not.toBeNull();
    expect(activeArp(kit('chord', false))).toBeNull();
    expect(activeArp(kit('note', true))).toBeNull();
  });
});
