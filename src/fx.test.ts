import { describe, expect, it } from 'vitest';
import { ceilingCurve, DEFAULT_MIX, delaySeconds } from './audio/fx';

describe('output ceiling', () => {
  const c = ceilingCurve();
  it('never exceeds full scale', () => {
    expect(Math.max(...c.map(Math.abs))).toBeLessThanOrEqual(1);
    // input beyond ±1 clamps to the ends: just under full scale
    expect(c[c.length - 1]).toBeGreaterThan(0.9);
    expect(c[0]).toBeCloseTo(-c[c.length - 1], 6);
  });
  it('is transparent below the knee', () => {
    const mid = (c.length - 1) / 2;
    const at = (x: number) => c[Math.round(mid + x * mid)];
    expect(at(0.5)).toBeCloseTo(0.5, 2);
    expect(at(-0.3)).toBeCloseTo(-0.3, 2);
  });
  it('is monotonic', () => {
    for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThanOrEqual(c[i - 1]);
  });
});

describe('mix defaults', () => {
  it('delay is a dotted eighth', () => expect(delaySeconds(120)).toBeCloseTo(0.375));
  it('sends are in range', () => {
    for (const v of [...DEFAULT_MIX.reverb, ...DEFAULT_MIX.delay]) expect(v).toBeGreaterThanOrEqual(0);
  });
});
