import { describe, expect, it } from 'vitest';
import { audioSegments } from './audioLayers';

describe('audio layer segments', () => {
  it('plays a take recorded from the loop start in one piece', () => {
    expect(audioSegments(0, 8)).toEqual([{ atBeat: 0, offsetBeats: 0, beats: 8 }]);
  });
  it('wraps a punch-in take round the loop end', () => {
    // punched in at beat 4 of an 8-beat loop: beats 4..8 of the take play at the loop start
    expect(audioSegments(4, 8)).toEqual([
      { atBeat: 0, offsetBeats: 4, beats: 4 },
      { atBeat: 4, offsetBeats: 0, beats: 4 },
    ]);
  });
  it('treats a start at the loop length as the loop start', () => {
    expect(audioSegments(16, 16)).toHaveLength(1);
    expect(audioSegments(-4, 16)[1].atBeat).toBe(12);
  });
  it('covers the loop exactly', () => {
    for (const s of [0, 1, 3.5, 7.99]) {
      const segs = audioSegments(s, 8);
      expect(segs.reduce((t, x) => t + x.beats, 0)).toBeCloseTo(8);
    }
  });
});
