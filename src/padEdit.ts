// Keyboard editing on the pad panel: moving the selected pad around a 4x4 grid and
// cycling settings. Pure helpers; padKeys.ts binds them.

/** Move pad index `pad` (0..15, row-major 4x4) by dx/dy, staying inside the grid. */
export function movePad(pad: number, dx: number, dy: number): number {
  const x = Math.min(3, Math.max(0, (pad % 4) + dx));
  const y = Math.min(3, Math.max(0, Math.floor(pad / 4) + dy));
  return y * 4 + x;
}

/** The item after (dir 1) or before (dir -1) `cur` in `list`, wrapping. Unknown `cur` starts at the first item. */
export function cycle<T>(list: readonly T[], cur: T, dir: 1 | -1 = 1): T {
  const i = list.indexOf(cur);
  if (i < 0) return list[0];
  return list[(i + dir + list.length) % list.length];
}

export const CHOKE_GROUPS: (number | null)[] = [null, 1, 2, 3, 4];
