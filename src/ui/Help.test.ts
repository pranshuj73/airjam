import { describe, expect, it } from 'vitest';
import { helpMatch } from './Help';

describe('help filter', () => {
  const c = { title: 'Export track WAV', group: 'export', leader: 'xw', key: undefined };
  it('matches everything when empty', () => expect(helpMatch(c, '  ')).toBe(true));
  it('matches title, group and keys, ignoring case', () => {
    expect(helpMatch(c, 'wav')).toBe(true);
    expect(helpMatch(c, 'EXPORT')).toBe(true);
    expect(helpMatch(c, 'xw')).toBe(true);
    expect(helpMatch(c, 'tempo')).toBe(false);
  });
});
