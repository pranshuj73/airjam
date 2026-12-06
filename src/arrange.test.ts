import { describe, expect, it } from 'vitest';
import { cleanArrangement, jumpTarget, nextPos, songBeats, songScenes } from './arrange';
import type { ArrangementEntry, Project, Scene } from './types';

const scene = (id: string, bars: Scene['bars'] = 2): Scene => ({ id, name: id, bars, layers: [], redo: [] });

describe('arrangement stepping', () => {
  const arr: ArrangementEntry[] = [{ sceneId: 'a', repeats: 2 }, { sceneId: 'b', repeats: 1 }, { sceneId: 'a', repeats: 1 }];

  it('walks repeats, then entries, then ends', () => {
    const seen: string[] = [];
    let pos: { index: number; pass: number } | null = { index: 0, pass: 0 };
    while (pos) { seen.push(`${arr[pos.index].sceneId}${pos.pass}`); pos = nextPos(arr, pos); }
    expect(seen).toEqual(['a0', 'a1', 'b0', 'a0']);
  });

  it('ends after the last loop of the last entry', () => {
    expect(nextPos(arr, { index: 2, pass: 0 })).toBeNull();
  });
});

describe('cleanArrangement', () => {
  it('drops entries for deleted scenes and clamps repeats', () => {
    const out = cleanArrangement(
      [{ sceneId: 'a', repeats: 0 }, { sceneId: 'gone', repeats: 2 }, { sceneId: 'b', repeats: 999 }, { sceneId: 'a', repeats: 2.6 }],
      [scene('a'), scene('b')],
    );
    expect(out).toEqual([{ sceneId: 'a', repeats: 1 }, { sceneId: 'b', repeats: 64 }, { sceneId: 'a', repeats: 3 }]);
  });
  it('treats a missing arrangement as empty', () => expect(cleanArrangement(undefined, [scene('a')])).toEqual([]));
});

describe('song length', () => {
  it('sums bars × loops', () => {
    const p = {
      scenes: [scene('a', 2), scene('b', 4)],
      arrangement: [{ sceneId: 'a', repeats: 2 }, { sceneId: 'b', repeats: 1 }],
    } as unknown as Project;
    expect(songBeats(p)).toBe(2 * 4 * 2 + 4 * 4);
    expect(songScenes(p).repeats).toEqual([2, 1]);
  });
});

describe('jumping by hand', () => {
  const arr: ArrangementEntry[] = [{ sceneId: 'a', repeats: 2 }, { sceneId: 'b', repeats: 1 }, { sceneId: 'a', repeats: 1 }, { sceneId: 'c', repeats: 4 }];
  it('goes to the next entry for that scene', () => {
    expect(jumpTarget(arr, { index: 0, pass: 1 }, 'a')).toEqual({ index: 2, pass: 0 });
    expect(jumpTarget(arr, { index: 1, pass: 0 }, 'c')).toEqual({ index: 3, pass: 0 });
  });
  it('wraps to the top of the song', () => {
    expect(jumpTarget(arr, { index: 3, pass: 0 }, 'b')).toEqual({ index: 1, pass: 0 });
  });
  it('returns null for a scene not in the song', () => {
    expect(jumpTarget(arr, { index: 0, pass: 0 }, 'z')).toBeNull();
  });
});
