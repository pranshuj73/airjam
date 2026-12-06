import { describe, expect, it } from 'vitest';
import { clampIndex, confirmPress, listWindow, moveItem } from './listNav';

describe('listWindow', () => {
  it('shows everything when it fits', () => {
    expect(listWindow(3, 5, 2)).toEqual({ start: 0, end: 3, hiddenAbove: 0, hiddenBelow: 0 });
  });
  it('centres the cursor and counts hidden rows', () => {
    expect(listWindow(10, 4, 5)).toEqual({ start: 3, end: 7, hiddenAbove: 3, hiddenBelow: 3 });
  });
  it('pins to the ends', () => {
    expect(listWindow(10, 4, 0)).toMatchObject({ start: 0, end: 4, hiddenAbove: 0, hiddenBelow: 6 });
    expect(listWindow(10, 4, 9)).toMatchObject({ start: 6, end: 10, hiddenAbove: 6, hiddenBelow: 0 });
  });
  it('always shows at least one row and clamps a stray cursor', () => {
    expect(listWindow(5, 0, 99)).toMatchObject({ start: 4, end: 5 });
  });
});

describe('clampIndex', () => {
  it('clamps into the list', () => {
    expect(clampIndex(-1, 3)).toBe(0);
    expect(clampIndex(7, 3)).toBe(2);
    expect(clampIndex(2, 0)).toBe(0);
  });
});

describe('moveItem', () => {
  it('swaps with the neighbour', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
  });
  it('leaves the ends alone', () => {
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });
});

describe('confirmPress', () => {
  it('needs the same key twice within the window', () => {
    const c = confirmPress(1000);
    expect(c('x', 0)).toBe(false);
    expect(c('x', 500)).toBe(true);
    expect(c('x', 600)).toBe(false);
    expect(c('x', 2000)).toBe(false);
    expect(c('y', 2100)).toBe(false);
    expect(c('x', 2200)).toBe(false);
  });
});
