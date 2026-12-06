import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({ get: vi.fn(), set: vi.fn() }));
const { layerWindow } = await import('./Timeline');

const ids = ['a', 'b', 'c', 'd', 'e', 'f'];

describe('layerWindow', () => {
  it('shows everything when it fits', () => expect(layerWindow(ids, 8, null)).toEqual({ start: 0, end: 6 }));
  it('shows the newest layers with nothing selected', () => expect(layerWindow(ids, 3, null)).toEqual({ start: 3, end: 6 }));
  it('centres the selected layer', () => expect(layerWindow(ids, 3, 'c')).toEqual({ start: 1, end: 4 }));
  it('clamps at the ends', () => {
    expect(layerWindow(ids, 3, 'a')).toEqual({ start: 0, end: 3 });
    expect(layerWindow(ids, 3, 'f')).toEqual({ start: 3, end: 6 });
  });
});
