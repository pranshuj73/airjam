import { describe, expect, it } from 'vitest';
import { matchKey } from './panelKeys';

const ev = (key: string, shiftKey = false) => ({ key, shiftKey });

describe('matchKey', () => {
  it('matches single characters exactly (case is the shift)', () => {
    expect(matchKey(ev('h'), 'h')).toBe(true);
    expect(matchKey(ev('H', true), 'H')).toBe(true);
    expect(matchKey(ev('H', true), 'h')).toBe(false);
  });
  it('matches named keys with and without shift', () => {
    expect(matchKey(ev('ArrowLeft'), 'ArrowLeft')).toBe(true);
    expect(matchKey(ev('ArrowLeft', true), 'ArrowLeft')).toBe(false);
    expect(matchKey(ev('ArrowLeft', true), 'shift+ArrowLeft')).toBe(true);
  });
});
