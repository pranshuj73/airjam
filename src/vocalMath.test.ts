import { describe, expect, it } from 'vitest';
import { DEFAULT_GATE_DB, dropTake, extractFrames, gateTake, joinChunks, rmsDb, roomToneDb, takeLag, trimRange } from './vocalMath';

const tone = (n: number, amp: number) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(i / 5));

describe('take alignment', () => {
  it('adds mic latency to what the singer hears', () => {
    expect(takeLag({ outputLatency: 0.03, mic: 0.012 })).toBeCloseTo(0.042);
  });
  it('prefers the calibrated offset', () => {
    expect(takeLag({ outputLatency: 0.03, calibrated: 0.05, mic: 0.01 })).toBeCloseTo(0.06);
  });
  it('never goes negative', () => {
    expect(takeLag({ outputLatency: 0, calibrated: -0.04, mic: 0.01 })).toBe(0);
  });
});

describe('chunk stitching', () => {
  const chunks = [{ frame: 100, data: Float32Array.from([1, 2, 3]) }, { frame: 103, data: Float32Array.from([4, 5]) }];
  it('extracts across chunk boundaries', () => {
    expect([...extractFrames(chunks, 101, 3)]).toEqual([2, 3, 4]);
  });
  it('pads frames outside the capture with silence', () => {
    expect([...extractFrames(chunks, 98, 4)]).toEqual([0, 0, 1, 2]);
    expect([...extractFrames(chunks, 104, 3)]).toEqual([5, 0, 0]);
  });
  it('joins everything', () => {
    const j = joinChunks(chunks);
    expect(j.frame).toBe(100);
    expect([...j.data]).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('room tone and gate', () => {
  const sr = 8000;
  it('learns the quiet level, ignoring a click', () => {
    const quiet = tone(sr, 0.001);
    quiet[100] = 0.9;
    expect(roomToneDb(quiet, sr)).toBeLessThan(-55);
  });
  it('turns noise down and leaves singing alone', () => {
    const noise = tone(sr, 0.002), voice = tone(sr, 0.3);
    const take = new Float32Array(sr * 3);
    take.set(noise, 0); take.set(voice, sr); take.set(noise, sr * 2);
    const out = gateTake(take, sr, DEFAULT_GATE_DB + 20, { holdMs: 50, releaseMs: 50 });
    expect(rmsDb(out.subarray(sr + sr / 4, sr + sr * 3 / 4))).toBeCloseTo(rmsDb(voice.subarray(sr / 4, sr * 3 / 4)), 1);
    expect(rmsDb(out.subarray(sr * 2 + sr / 2))).toBeLessThan(rmsDb(noise) - 20);
  });
});

describe('trimming a free take', () => {
  it('keeps the sung part with a little padding', () => {
    const sr = 1000;
    const take = new Float32Array(3000);
    take.set(tone(1000, 0.3), 1000);
    const [a, b] = trimRange(take, sr, -40, 50)!;
    expect(a).toBe(950);
    expect(b).toBe(2050);
  });
  it('returns null for silence', () => {
    expect(trimRange(new Float32Array(1000), 1000, -40)).toBeNull();
  });
});

describe('take bookkeeping', () => {
  it('keeps the selection when another take goes', () => {
    expect(dropTake(['a', 'b', 'c'], 'c', 'a')).toEqual({ takes: ['b', 'c'], selected: 'c' });
  });
  it('selects the neighbour when the playing take goes', () => {
    expect(dropTake(['a', 'b', 'c'], 'b', 'b')).toEqual({ takes: ['a', 'c'], selected: 'c' });
    expect(dropTake(['a', 'b'], 'b', 'b')).toEqual({ takes: ['a'], selected: 'a' });
    expect(dropTake(['a'], 'a', 'a')).toEqual({ takes: [], selected: null });
  });
});
