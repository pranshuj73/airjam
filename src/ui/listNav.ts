// Keyboard list helpers shared by the scenes and song panels: a cursor over a list, and a
// window of rows around it so long lists never scroll (they show "+N more" instead).
import { useEffect, useState, type RefObject } from 'react';

/** Keep `i` inside a list of `n` items (0 for an empty list). */
export const clampIndex = (i: number, n: number) => (n <= 0 ? 0 : Math.max(0, Math.min(n - 1, i)));

/**
 * The rows to show: at most `fit` of `n`, keeping `cursor` inside and roughly centred.
 * `hiddenAbove`/`hiddenBelow` feed the "+N more" markers.
 */
export function listWindow(n: number, fit: number, cursor: number): { start: number; end: number; hiddenAbove: number; hiddenBelow: number } {
  const f = Math.max(1, Math.floor(fit));
  if (n <= f) return { start: 0, end: n, hiddenAbove: 0, hiddenBelow: 0 };
  const c = clampIndex(cursor, n);
  const start = Math.max(0, Math.min(n - f, c - Math.floor(f / 2)));
  return { start, end: start + f, hiddenAbove: start, hiddenBelow: n - start - f };
}

/** `arr` with item `i` moved one place in `dir` (unchanged at the ends). */
export function moveItem<T>(arr: readonly T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (i < 0 || i >= arr.length || j < 0 || j >= arr.length) return [...arr];
  const b = [...arr];
  [b[i], b[j]] = [b[j], b[i]];
  return b;
}

/** A press that must be repeated within `ms` to count (e.g. x x to delete). */
export function confirmPress(ms = 1500) {
  let armed: { key: string; at: number } | null = null;
  return (key: string, now = Date.now()): boolean => {
    if (armed && armed.key === key && now - armed.at <= ms) { armed = null; return true; }
    armed = { key, at: now };
    return false;
  };
}

/** How many rows of `rowPx` fit in the element (re-measured on resize). */
export function useRowsFit(ref: RefObject<HTMLElement | null>, rowPx: number, fallback = 6): number {
  const [fit, setFit] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setFit(Math.max(1, Math.floor(el.clientHeight / rowPx)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, rowPx]);
  return fit;
}
