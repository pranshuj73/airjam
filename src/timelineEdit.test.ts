import { describe, expect, it } from 'vitest';
import {
  addHit, cursorLayer, deleteAt, hitAtCursor, jumpBeat, moveCursor, moveHit, nextQuantize, pasteEvents, snap, stepBeats, toggleAccent,
} from './timelineEdit';
import { ACCENT_VEL, DEFAULT_VEL } from './groove';
import type { Layer, PadEvent } from './types';

const ev = (pad: number, time: number, grid: 0 | 1 = 0): PadEvent => ({ grid, kitId: 'k', pad, time, dur: 0.25, vel: DEFAULT_VEL });

describe('cursor', () => {
  it('steps on the layer grid', () => {
    expect(stepBeats(16)).toBe(0.25);
    expect(stepBeats(4)).toBe(1);
    expect(stepBeats(null)).toBe(0.25);
  });
  it('moves and wraps around the loop', () => {
    expect(moveCursor(0, 1, 0.25, 8)).toBe(0.25);
    expect(moveCursor(0, -1, 0.25, 8)).toBe(7.75);
    expect(moveCursor(7.75, 1, 0.25, 8)).toBe(0);
  });
  it('snaps an off-grid cursor first', () => {
    expect(moveCursor(0.3, 1, 0.5, 8)).toBe(1);
    expect(snap(7.9, 0.25, 8)).toBe(0);
  });
  it('jumps to beat lines', () => {
    expect(jumpBeat(0.25, 1, 8)).toBe(1);
    expect(jumpBeat(1, 1, 8)).toBe(2);
    expect(jumpBeat(1.5, -1, 8)).toBe(1);
    expect(jumpBeat(0, -1, 8)).toBe(7);
    expect(jumpBeat(7.5, 1, 8)).toBe(0);
  });
});

describe('hit under the cursor', () => {
  const events = [ev(0, 1), ev(3, 1.02), ev(5, 2)];
  it('finds hits on the cursor step and prefers the selected pad', () => {
    expect(hitAtCursor(events, 1, 0.25, 8)).toBe(0);
    expect(hitAtCursor(events, 1, 0.25, 8, { grid: 0, pad: 3 })).toBe(1);
    expect(hitAtCursor(events, 1.5, 0.25, 8)).toBe(-1);
  });
  it('matches a hit just before the loop end on step 0', () => {
    expect(hitAtCursor([ev(1, 7.95)], 0, 0.25, 8)).toBe(0);
  });
});

describe('edits', () => {
  it('adds a hit at the cursor, replacing the same pad on that step', () => {
    const a = addHit([ev(0, 1)], 1, 0.25, 8, { grid: 0, pad: 0, kitId: 'k' }, true);
    expect(a).toHaveLength(1);
    expect(a[0].vel).toBe(ACCENT_VEL);
    expect(addHit([ev(0, 1)], 1, 0.25, 8, { grid: 0, pad: 1, kitId: 'k' })).toHaveLength(2);
  });
  it('deletes, moves and accents', () => {
    const e = [ev(0, 1), ev(1, 2)];
    expect(deleteAt(e, 0)).toEqual([e[1]]);
    expect(deleteAt(e, -1)).toBe(e);
    expect(moveHit(e, 1, -1, 0.25, 8)[1].time).toBe(1.75);
    expect(toggleAccent(e, 0)[0].vel).toBe(ACCENT_VEL);
    expect(toggleAccent(toggleAccent(e, 0), 0)[0].vel).toBe(DEFAULT_VEL);
  });
  it('cycles quantize 1/16 → 1/8 → 1/4 → off', () => {
    expect([nextQuantize(16), nextQuantize(8), nextQuantize(4), nextQuantize(null)]).toEqual([8, 4, null, 16]);
  });
  it('pastes without duplicating and wraps times', () => {
    const out = pasteEvents([ev(0, 1)], [ev(0, 1), ev(2, 9)], 8);
    expect(out).toHaveLength(2);
    expect(out[1].time).toBe(1);
  });
  it('picks the cursor layer', () => {
    const layers = [{ id: 'a' }, { id: 'b' }] as Layer[];
    expect(cursorLayer(layers, 'a')?.id).toBe('a');
    expect(cursorLayer(layers, 'zz')?.id).toBe('b');
    expect(cursorLayer([], null)).toBeNull();
  });
});
