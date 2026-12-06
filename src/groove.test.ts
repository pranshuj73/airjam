import { describe, expect, it } from 'vitest';
import { ACCENT_VEL, DEFAULT_VEL, MAX_SWING, calibrationOffset, eventHash, inferLoop, liveGain, median, swung, tapBpm, velocityGain } from './groove';

describe('tempo', () => {
  it('takes the median of tap gaps', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(tapBpm([0])).toBeNull();
    expect(tapBpm([0, 500, 1000, 1500])).toBeCloseTo(120);
    // one sloppy tap doesn't move it
    expect(tapBpm([0, 500, 1000, 1700, 2200, 2700])).toBeCloseTo(120);
  });
  it('infers a 2-bar loop at 120 from a 4 s loop of 8th-note hits', () => {
    const hits = Array.from({ length: 16 }, (_, i) => i * 0.25 + (i % 2 ? 0.01 : -0.01));
    expect(inferLoop(4, hits)).toMatchObject({ bars: 2, bpm: 120 });
  });
  it('prefers the tempo whose grid fits the hits', () => {
    // 4 s, hits on dotted-8th-ish positions that only fit a 16th grid at 120
    const hits = [0, 0.375, 0.75, 1.125, 2, 2.375];
    expect(inferLoop(4, hits).bpm).toBeCloseTo(120);
  });
  it('clamps when no bar count fits the tempo range', () => {
    const r = inferLoop(60, []);
    expect(r.bars).toBe(8);
    expect(r.bpm).toBe(50);
  });
});

describe('calibration', () => {
  const clicks = Array.from({ length: 12 }, (_, i) => 1 + i * 0.6);
  it('measures the median lag of taps behind clicks', () => {
    const taps = clicks.slice(4).map((c, i) => c + 0.04 + (i % 2 ? 0.01 : -0.01));
    expect(calibrationOffset(taps, clicks)).toBeCloseTo(0.04);
  });
  it('ignores stray taps and needs four good ones', () => {
    expect(calibrationOffset([1.04, 1.64, 2.24], clicks)).toBeNull();
    expect(calibrationOffset([1.04, 1.64, 2.24, 2.84, 3.1], clicks)).toBeCloseTo(0.04);
  });
});

describe('swing', () => {
  it('delays only off-beat grid steps', () => {
    expect(swung(0, 16, 0.5)).toBe(0);
    expect(swung(0.25, 16, 0.5)).toBeCloseTo(0.375);
    expect(swung(0.5, 16, 0.5)).toBe(0.5);
    expect(swung(0.75, 16, 0.5)).toBeCloseTo(0.875);
  });
  it('swings 8ths on a 1/8 grid and nothing without a grid', () => {
    expect(swung(1.5, 8, 1 / 3)).toBeCloseTo(1.5 + 0.5 / 3);
    expect(swung(1, 8, 1 / 3)).toBe(1);
    expect(swung(0.25, null, 0.5)).toBe(0.25);
    expect(swung(0.25, 16, 0)).toBe(0.25);
  });
  it('clamps to the max and leaves off-grid times alone', () => {
    expect(swung(0.25, 16, 2)).toBeCloseTo(0.25 + MAX_SWING * 0.25);
    expect(swung(0.3, 16, 0.5)).toBe(0.3);
  });
});

describe('velocity', () => {
  const ev = { grid: 0 as const, pad: 3, time: 1.5 };
  it('is stable per event', () => {
    expect(velocityGain(ev)).toBe(velocityGain({ ...ev }));
    expect(eventHash(ev)).toBeGreaterThanOrEqual(0);
    expect(eventHash(ev)).toBeLessThan(1);
  });
  it('humanizes normal hits within ±8% and varies between events', () => {
    const gains = Array.from({ length: 32 }, (_, i) => velocityGain({ grid: 0, pad: i % 16, time: i * 0.25 }));
    for (const g of gains) { expect(g).toBeGreaterThanOrEqual(0.92); expect(g).toBeLessThanOrEqual(1.08); }
    expect(new Set(gains.map((g) => g.toFixed(3))).size).toBeGreaterThan(10);
  });
  it('plays accents exactly 1.25x and missing velocity as normal', () => {
    expect(velocityGain({ ...ev, vel: ACCENT_VEL })).toBeCloseTo(1.25);
    expect(velocityGain(ev)).toBe(velocityGain({ ...ev, vel: DEFAULT_VEL }));
    expect(liveGain(true)).toBeCloseTo(1.25);
    expect(liveGain(false)).toBe(1);
  });
});
