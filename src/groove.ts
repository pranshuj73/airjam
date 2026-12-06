// Pure timing and dynamics helpers: velocity, swing, tap tempo, loop inference.
// No audio or store access here, so everything is unit-testable.
import type { PadEvent } from './types';

// ---------- velocity ----------

/** Velocity of a normal hit, and of an accented one (Shift + pad). */
export const DEFAULT_VEL = 0.8;
export const ACCENT_VEL = 1;
/** Hits at or above this velocity count as accents. */
export const isAccent = (vel: number | undefined) => (vel ?? DEFAULT_VEL) >= 0.95;

/** How much a non-accented hit's level wanders on playback (± fraction). */
const HUMANIZE = 0.08;

/** Small stable hash of an event's identity → 0..1. Same event, same number, every playback. */
export function eventHash(ev: Pick<PadEvent, 'grid' | 'pad' | 'time'>): number {
  let h = 2166136261 ^ (ev.grid * 31 + ev.pad);
  h = Math.imul(h ^ Math.round(ev.time * 960), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/**
 * Gain multiplier for a recorded hit. A normal hit (velocity 0.8) plays at 1x, an accent at 1.25x.
 * Non-accented hits get a small deterministic wobble so repeated hits don't sound machine-gunned.
 */
export function velocityGain(ev: Pick<PadEvent, 'grid' | 'pad' | 'time' | 'vel'>): number {
  const vel = ev.vel ?? DEFAULT_VEL;
  const base = vel / DEFAULT_VEL;
  if (isAccent(vel)) return base;
  return base * (1 + (eventHash(ev) * 2 - 1) * HUMANIZE);
}

/** Gain for a live (unrecorded) hit. */
export const liveGain = (accent: boolean) => (accent ? ACCENT_VEL : DEFAULT_VEL) / DEFAULT_VEL;
