import { describe, expect, it } from 'vitest';
import { evenRegions, followView, hitRegions, listWindow, markRegion, nextOnset, onsetTimes, viewFor, zoomAround, type PcmLike } from './chopMath';

/** A mono buffer: silence with short bursts of noise at the given times. */
function bursts(times: number[], sr = 48000, dur = 2): PcmLike {
  const d = new Float32Array(sr * dur);
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const t of times) for (let i = 0; i < sr * 0.08; i++) d[Math.floor(t * sr) + i] = rnd() * 0.8 * Math.exp(-i / (sr * 0.02));
  return { sampleRate: sr, length: d.length, numberOfChannels: 1, getChannelData: () => d };
}

describe('hit detection', () => {
  const buf = bursts([0.25, 0.75, 1.25]);
  it('finds each burst', () => {
    const on = onsetTimes(buf, 0, 2, 0.5);
    expect(on).toHaveLength(3);
    [0.25, 0.75, 1.25].forEach((t, i) => expect(Math.abs(on[i] - t)).toBeLessThan(0.05));
  });
  it('makes one region per burst', () => {
    expect(hitRegions(buf, 0, 2, 0.5)).toHaveLength(3);
  });
  it('splits evenly', () => {
    expect(evenRegions(2, 4)).toEqual([[0, 0.5], [0.5, 1], [1, 1.5], [1.5, 2]]);
  });
});

describe('cursor and view', () => {
  it('pans to keep the cursor in view', () => {
    expect(followView([0, 1], 0.5, 10)).toEqual([0, 1]);
    const [a, b] = followView([0, 1], 1.5, 10);
    expect(b - a).toBeCloseTo(1);
    expect(1.5).toBeLessThan(b);
    expect(followView([5, 6], 0, 10)[0]).toBe(0);
  });
  it('zooms around the cursor and stays in bounds', () => {
    const [a, b] = zoomAround([0, 4], 2, 0.5, 4);
    expect(b - a).toBeCloseTo(2);
    expect(a).toBeCloseTo(1);
    expect(zoomAround([0, 4], 2, 4, 4)).toEqual([0, 4]);
    const tiny = zoomAround([0, 0.06], 0.03, 0.1, 4);
    expect(tiny[1] - tiny[0]).toBeCloseTo(0.05);
  });
  it('frames a region', () => {
    const [a, b] = viewFor(1, 2, 10);
    expect(a).toBeLessThan(1);
    expect(b).toBeGreaterThan(2);
  });
  it('jumps between hits', () => {
    const on = [0.2, 0.5, 0.9];
    expect(nextOnset(on, 0.2, 1)).toBe(0.5);
    expect(nextOnset(on, 0.5, -1)).toBe(0.2);
    expect(nextOnset(on, 0.9, 1)).toBeNull();
    expect(nextOnset(on, 0.1, -1)).toBeNull();
  });
});

describe('chop list window', () => {
  it('shows everything when it fits', () => expect(listWindow(5, 8, 2)).toEqual({ start: 0, end: 5 }));
  it('keeps the selection in view', () => {
    expect(listWindow(30, 10, 25)).toEqual({ start: 20, end: 30 });
    expect(listWindow(30, 10, 12)).toEqual({ start: 7, end: 17 });
    expect(listWindow(30, 10, -1)).toEqual({ start: 0, end: 10 });
  });
});

describe('marks', () => {
  it('needs both ends and orders them', () => {
    expect(markRegion({ start: 1 })).toBeNull();
    expect(markRegion({ start: 2, end: 1 })).toEqual([1, 2]);
    expect(markRegion({ start: 1, end: 1.01 })).toBeNull();
  });
});
