import { describe, expect, it } from 'vitest';
import { CHOKE_GROUPS, cycle, movePad } from './padEdit';

describe('movePad', () => {
  it('moves within the 4x4 and stops at the edges', () => {
    expect(movePad(0, 1, 0)).toBe(1);
    expect(movePad(0, 0, 1)).toBe(4);
    expect(movePad(0, -1, 0)).toBe(0);
    expect(movePad(15, 1, 1)).toBe(15);
    expect(movePad(3, 1, 0)).toBe(3);
    expect(movePad(5, -1, -1)).toBe(0);
  });
});

describe('cycle', () => {
  it('wraps both ways', () => {
    expect(cycle(['a', 'b', 'c'], 'c')).toBe('a');
    expect(cycle(['a', 'b', 'c'], 'a', -1)).toBe('c');
    expect(cycle(['a', 'b'], 'z')).toBe('a');
  });
  it('cycles choke groups through none', () => {
    expect(cycle(CHOKE_GROUPS, 4)).toBeNull();
    expect(cycle(CHOKE_GROUPS, null)).toBe(1);
  });
});
