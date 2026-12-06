// Keyboard editing of a layer on the timeline: a cursor (in beats) over the layer's grid, and
// pure edits on its events. Timeline.tsx binds these to keys (vim-like, see panelKeys.ts).
import type { GridIndex, Layer, PadEvent, QuantizeGrid } from './types';
import { ACCENT_VEL, DEFAULT_VEL, isAccent } from './groove';

/** Cursor step in beats: the layer's quantize grid, or 1/16 when quantize is off. */
export const stepBeats = (q: QuantizeGrid) => (q ? 4 / q : 0.25);

const wrap = (t: number, loop: number) => ((t % loop) + loop) % loop;

/** Snap a beat position onto the step grid, inside the loop. */
export function snap(t: number, step: number, loop: number) {
  return wrap(Math.round(t / step) * step, loop);
}

/** Move the cursor by `steps` grid steps, wrapping around the loop. */
export function moveCursor(cursor: number, steps: number, step: number, loop: number) {
  return snap(snap(cursor, step, loop) + steps * step, step, loop);
}

/** Jump to the next (dir 1) or previous (dir -1) beat line. */
export function jumpBeat(cursor: number, dir: 1 | -1, loop: number) {
  const b = dir > 0 ? Math.floor(cursor + 1e-6) + 1 : Math.ceil(cursor - 1e-6) - 1;
  return wrap(b, loop);
}

/** The last grid step of the loop. */
export const lastStep = (step: number, loop: number) => loop - step;

/** Does `ev` sit on the cursor's grid step? (its time snapped to the step grid) */
const onCursor = (ev: PadEvent, cursor: number, step: number, loop: number) =>
  Math.abs(snap(ev.time, step, loop) - snap(cursor, step, loop)) < 1e-6;

/**
 * The event under the cursor: on the cursor's step, preferring the given pad, then the
 * nearest in time. -1 when there is none.
 */
export function hitAtCursor(events: PadEvent[], cursor: number, step: number, loop: number, prefer?: { grid: GridIndex; pad: number } | null): number {
  let best = -1, bestScore = Infinity;
  events.forEach((ev, i) => {
    if (!onCursor(ev, cursor, step, loop)) return;
    const preferred = prefer && ev.grid === prefer.grid && ev.pad === prefer.pad;
    const score = (preferred ? 0 : 1000) + Math.abs(wrap(ev.time - cursor + loop / 2, loop) - loop / 2);
    if (score < bestScore) { best = i; bestScore = score; }
  });
  return best;
}

/** Add a hit at the cursor (replacing one of the same pad already on that step). */
export function addHit(events: PadEvent[], cursor: number, step: number, loop: number, hit: { grid: GridIndex; pad: number; kitId: string }, accent = false): PadEvent[] {
  const time = snap(cursor, step, loop);
  const rest = events.filter((ev) => !(ev.grid === hit.grid && ev.pad === hit.pad && onCursor(ev, time, step, loop)));
  return [...rest, { ...hit, time, dur: 0.25, vel: accent ? ACCENT_VEL : DEFAULT_VEL }];
}

export const deleteAt = (events: PadEvent[], i: number) => (i < 0 ? events : events.filter((_, j) => j !== i));

/** Move event `i` by `steps` grid steps (snapped, wrapping). */
export function moveHit(events: PadEvent[], i: number, steps: number, step: number, loop: number): PadEvent[] {
  if (i < 0) return events;
  return events.map((ev, j) => (j === i ? { ...ev, time: moveCursor(ev.time, steps, step, loop) } : ev));
}

export function toggleAccent(events: PadEvent[], i: number): PadEvent[] {
  if (i < 0) return events;
  return events.map((ev, j) => (j === i ? { ...ev, vel: isAccent(ev.vel) ? DEFAULT_VEL : ACCENT_VEL } : ev));
}

const QUANTIZE_CYCLE: QuantizeGrid[] = [16, 8, 4, null];
export function nextQuantize(q: QuantizeGrid): QuantizeGrid {
  return QUANTIZE_CYCLE[(QUANTIZE_CYCLE.indexOf(q) + 1) % QUANTIZE_CYCLE.length];
}
export const quantizeName = (q: QuantizeGrid) => (q ? `1/${q}` : 'off');

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Round to 2 decimals so repeated nudges don't drift. */
export const r2 = (v: number) => Math.round(v * 100) / 100;

/** Paste copied events into a layer `loop` beats long: times wrap into the loop, exact duplicates are dropped. */
export function pasteEvents(into: PadEvent[], copied: PadEvent[], loop: number): PadEvent[] {
  const key = (e: PadEvent) => `${e.grid}:${e.pad}:${e.kitId}:${wrap(e.time, loop).toFixed(4)}`;
  const have = new Set(into.map(key));
  const add = copied.map((e) => ({ ...e, time: wrap(e.time, loop) })).filter((e) => !have.has(key(e)));
  return [...into, ...add];
}

/** The layer the timeline cursor is on: the selected one, else the newest. */
export function cursorLayer(layers: Layer[], selectedId: string | null): Layer | null {
  return layers.find((l) => l.id === selectedId) ?? layers.at(-1) ?? null;
}
