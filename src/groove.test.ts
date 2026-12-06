import { describe, expect, it } from 'vitest';
import { ACCENT_VEL, DEFAULT_VEL, MAX_SWING, eventHash, liveGain, swung, velocityGain } from './groove';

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
