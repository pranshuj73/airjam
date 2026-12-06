import { describe, expect, it } from 'vitest';
import { ACCENT_VEL, DEFAULT_VEL, eventHash, liveGain, velocityGain } from './groove';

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
