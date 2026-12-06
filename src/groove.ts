// Pure timing and dynamics helpers: velocity, swing, tap tempo, loop inference.
// No audio or store access here, so everything is unit-testable.
import type { PadEvent, QuantizeGrid } from './types';

// ---------- swing ----------

export const MAX_SWING = 0.75;

/** The note length swing pushes around: 8ths on a 1/4 or 1/8 grid, 16ths on a 1/16 grid. No grid, no swing. */
export function swingUnit(q: QuantizeGrid): number | null {
  if (!q) return null;
  return q === 16 ? 0.25 : 0.5;
}

/**
 * Delay every off-beat grid position (the "and"s) by `swing` of a unit, in beats.
 * 0 is straight, ~0.33 is a triplet shuffle, 0.75 is very lazy. Times off the grid are left alone.
 */
export function swung(t: number, q: QuantizeGrid, swing: number): number {
  const unit = swingUnit(q);
  if (!unit || !swing) return t;
  const k = Math.round(t / unit);
  if (Math.abs(t - k * unit) > 1e-6 || k % 2 === 0) return t;
  return t + Math.min(MAX_SWING, Math.max(0, swing)) * unit;
}

// ---------- tempo ----------

export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** BPM from tap times in ms (the last 8 taps; median interval, so one sloppy tap doesn't skew it). */
export function tapBpm(taps: number[]): number | null {
  const recent = taps.slice(-8);
  if (recent.length < 2) return null;
  const gaps = recent.slice(1).map((t, i) => t - recent[i]).filter((g) => g > 0);
  if (!gaps.length) return null;
  return 60000 / median(gaps);
}

export const LOOP_BARS = [1, 2, 4, 8] as const;

/**
 * Guess bars and BPM for a freely played first loop of `length` seconds whose hits fell at `hits`
 * (seconds from the loop start). Each bar count implies a tempo. A tempo whose 1/16 grid fits the
 * hits wins, with a nudge toward ~110 BPM to break ties between doubled and halved tempos.
 */
export function inferLoop(length: number, hits: number[], lo = 50, hi = 200): { bars: (typeof LOOP_BARS)[number]; bpm: number } {
  let best: { bars: (typeof LOOP_BARS)[number]; bpm: number; score: number } | null = null;
  for (const bars of LOOP_BARS) {
    const bpm = (bars * 4 * 60) / length;
    if (bpm < lo || bpm > hi) continue;
    const sixteenth = 60 / bpm / 4;
    const err = hits.length
      ? hits.reduce((sum, h) => { const k = h / sixteenth; return sum + Math.abs(k - Math.round(k)); }, 0) / hits.length
      : 0;
    const score = err + 0.35 * Math.abs(Math.log2(bpm / 110));
    if (!best || score < best.score) best = { bars, bpm, score };
  }
  if (best) return { bars: best.bars, bpm: best.bpm };
  // nothing in range: the bar count whose tempo comes closest, clamped
  const bars = LOOP_BARS.reduce((a, b) => {
    const d = (n: number) => { const bpm = (n * 240) / length; return bpm < lo ? lo / bpm : bpm / hi; };
    return d(b) < d(a) ? b : a;
  });
  return { bars, bpm: Math.min(hi, Math.max(lo, (bars * 240) / length)) };
}

// ---------- latency calibration ----------

/**
 * How late the player's taps land after the clicks they hear, in seconds: the median of each tap's
 * distance to its nearest click. Taps further than ~0.4 of a click gap from any click are strays.
 * Needs at least 4 good taps.
 */
export function calibrationOffset(taps: number[], clicks: number[]): number | null {
  if (clicks.length < 2) return null;
  const gap = clicks[1] - clicks[0];
  const offsets: number[] = [];
  for (const t of taps) {
    const nearest = clicks.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a));
    const d = t - nearest;
    if (Math.abs(d) <= gap * 0.4) offsets.push(d);
  }
  return offsets.length >= 4 ? median(offsets) : null;
}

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
