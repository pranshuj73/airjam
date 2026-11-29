import { describe, expect, it, vi } from 'vitest';

vi.mock('./controller', () => ({ setLive: vi.fn() }));
vi.mock('idb-keyval', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => {}) }));

const { Grabber, OneEuro, Selector } = await import('./gestures');

type P = { x: number; y: number; z: number; visibility: number };
const pt = (x: number, y: number): P => ({ x, y, z: 0, visibility: 1 });

/** Fake hand: wrist at (0.5, 0.8), middle MCP 0.2 above; thumb/index tips at `gap` apart, at height y. */
function hand(gap: number, y: number): P[] {
  const lm = Array.from({ length: 21 }, () => pt(0.5, 0.7));
  lm[0] = pt(0.5, 0.8);
  lm[9] = pt(0.5, 0.6);
  lm[4] = pt(0.5 - gap / 2, y);
  lm[8] = pt(0.5 + gap / 2, y);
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

describe('Grabber', () => {
  it('is relative: grabbing does not jump the value', () => {
    const g = new Grabber();
    const cur = () => 0.4;
    expect(g.update(hand(0.02, 0.5), 0, 'volume', cur)).toBeCloseTo(0.4);
  });
  it('moving up raises the value', () => {
    const g = new Grabber();
    const cur = () => 0.4;
    g.update(hand(0.02, 0.5), 0, 'volume', cur);
    let v = 0;
    for (let t = 16; t < 1000; t += 16) v = g.update(hand(0.02, 0.4), t, 'volume', cur)!;
    expect(v).toBeGreaterThan(0.55);
  });
  it('an open hand is not a grab', () => {
    const g = new Grabber();
    expect(g.update(hand(0.2, 0.5), 0, 'volume', () => 0.4)).toBe(null);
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
