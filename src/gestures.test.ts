import { describe, expect, it, vi } from 'vitest';

vi.mock('./controller', () => ({ setLive: vi.fn() }));
vi.mock('idb-keyval', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => {}) }));

const { Intensity, OneEuro, Selector, openness } = await import('./gestures');

type P = { x: number; y: number; z: number; visibility: number };
const pt = (x: number, y: number): P => ({ x, y, z: 0, visibility: 1 });

/** Fake hand: wrist (0.5, 0.9), knuckles 0.2 above; fingertips `ext` × knuckle distance from the wrist. */
function hand(ext: number): P[] {
  const lm = Array.from({ length: 21 }, () => pt(0.5, 0.7));
  lm[0] = pt(0.5, 0.9);
  for (const [tip, mcp] of [[8, 5], [12, 9], [16, 13], [20, 17]]) { lm[mcp] = pt(0.5, 0.7); lm[tip] = pt(0.5, 0.9 - 0.2 * ext); }
  return lm;
}

describe('Selector', () => {
  it('needs a count to hold 150ms before it selects', () => {
    const s = new Selector();
    expect(s.update(2, 0)).toBe(null);
    expect(s.update(2, 100)).toBe(null);
    expect(s.update(2, 160)).toBe('filter');
  });
  it('ignores a brief flicker', () => {
    const s = new Selector();
    s.update(1, 0); s.update(1, 200);
    expect(s.selected).toBe('volume');
    s.update(3, 210);
    expect(s.update(1, 260)).toBe('volume');
  });
  it('fist releases', () => {
    const s = new Selector();
    s.update(4, 0); s.update(4, 200);
    expect(s.selected).toBe('key');
    s.update(0, 300);
    expect(s.update(0, 500)).toBe(null);
  });
});

describe('openness', () => {
  it('fist is 0, open palm is 1', () => {
    expect(openness(hand(0.9))).toBe(0);
    expect(openness(hand(2))).toBe(1);
    const half = openness(hand(1.45));
    expect(half).toBeGreaterThan(0.4);
    expect(half).toBeLessThan(0.6);
  });
});

describe('Intensity', () => {
  it('tracks openness absolutely, and is null with no hand', () => {
    const i = new Intensity();
    expect(i.update(null, 0)).toBe(null);
    let v = 0;
    for (let t = 0; t < 1000; t += 16) v = i.update(hand(2), t)!;
    expect(v).toBeGreaterThan(0.95);
    for (let t = 1000; t < 2000; t += 16) v = i.update(hand(0.9), t)!;
    expect(v).toBeLessThan(0.05);
  });
});

describe('OneEuro', () => {
  it('smooths a noisy constant signal', () => {
    const f = new OneEuro();
    let out = 0;
    for (let t = 0; t < 2000; t += 16) out = f.filter(0.5 + (Math.random() - 0.5) * 0.02, t);
    expect(Math.abs(out - 0.5)).toBeLessThan(0.01);
  });
});
