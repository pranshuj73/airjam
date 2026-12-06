import { describe, expect, it } from 'vitest';
import { secondPass } from './resample';

describe('resample window', () => {
  it('is exactly one loop, starting after the first pass', () => {
    // 2 bars at 120 BPM = 4 s
    expect(secondPass(120, 2, 44100)).toEqual([176400, 176400]);
  });
  it('rounds to whole frames', () => {
    const [start, len] = secondPass(97, 1, 44100);
    expect(Number.isInteger(start) && Number.isInteger(len)).toBe(true);
  });
});
