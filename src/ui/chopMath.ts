// Pure helpers for the chop editor: hit detection, and the cursor/view maths behind its
// keyboard control (h/l move, w/b jump between hits, +/- zoom, the windowed chop list).

/** The parts of an AudioBuffer the maths needs (so tests can fake one). */
export interface PcmLike {
  sampleRate: number;
  length: number;
  numberOfChannels: number;
  getChannelData(c: number): Float32Array;
}

export type View = [number, number];

const HOP = 256, WIN = 512;

/** Short-time energy (dB) every HOP samples between a and b seconds. */
function energyDb(buf: PcmLike, a: number, b: number): number[] {
  const sr = buf.sampleRate;
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  const i0 = Math.floor(a * sr), i1 = Math.min(Math.floor(b * sr), buf.length - WIN);
  const db: number[] = [];
  for (let i = i0; i < i1; i += HOP) {
    let e = 0;
    for (const d of chans) for (let j = 0; j < WIN; j++) e += d[i + j] * d[i + j];
    db.push(10 * Math.log10(e / (WIN * chans.length) + 1e-10));
  }
  return db;
}

/** Every hit (where a sound starts) between a and b: frame index and how strong the jump was. sensitivity 0..1. */
function detect(db: number[], sr: number, sensitivity: number): { f: number; strength: number }[] {
  if (!db.length) return [];
  const top = Math.max(...db), floor = top - 40;
  const rise = 12 - sensitivity * 9; // dB jump over the recent level needed to count as a hit
  const minGap = Math.round((0.06 * sr) / HOP);
  const hits: { f: number; strength: number }[] = [];
  const at = (f: number) => (f < 0 ? -100 : db[f]);
  for (let f = 0; f < db.length; f++) {
    if (db[f] < floor || db[f] < at(f - 1)) continue;
    let before = Infinity;
    for (let k = 1; k <= 8; k++) before = Math.min(before, at(f - k)); // ~50ms back, so slow attacks count too
    const jump = db[f] - before;
    if (jump < rise) continue;
    const last = hits[hits.length - 1];
    if (last && f - last.f < minGap) { last.strength = Math.max(last.strength, jump); continue; }
    hits.push({ f, strength: jump });
  }
  return hits;
}

/** Times (s) of every hit between a and b, for w/b jumps. */
export function onsetTimes(buf: PcmLike, a: number, b: number, sensitivity: number): number[] {
  const db = energyDb(buf, a, b);
  return detect(db, buf.sampleRate, sensitivity).map((h) => Math.max(a, a + (h.f * HOP) / buf.sampleRate - 0.005));
}

/**
 * Up to 16 regions between a and b, each running from a hit until the next hit or until the
 * sound has faded (the strongest 16 hits win).
 */
export function hitRegions(buf: PcmLike, a: number, b: number, sensitivity: number): [number, number][] {
  const sr = buf.sampleRate;
  const db = energyDb(buf, a, b);
  const hits = detect(db, sr, sensitivity);
  const kept = [...hits].sort((x, y) => y.strength - x.strength).slice(0, 16).sort((x, y) => x.f - y.f);
  const t = (f: number) => a + (f * HOP) / sr;
  return kept.map((h, k) => {
    const next = k + 1 < kept.length ? kept[k + 1].f : db.length;
    let peak = h.f;
    for (let f = h.f; f < Math.min(next, h.f + 8); f++) if (db[f] > db[peak]) peak = f;
    let end = peak;
    while (end < next && db[end] > db[peak] - 30) end++;
    return [Math.max(a, t(h.f) - 0.005), Math.min(b, t(end))] as [number, number];
  }).filter(([s, e]) => e - s > 0.03);
}

export const evenRegions = (duration: number, n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => [(i * duration) / n, ((i + 1) * duration) / n]);

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Pan the view (keeping its span) so `t` sits inside it with a small margin. */
export function followView(view: View, t: number, duration: number): View {
  const [a, b] = view;
  const span = b - a;
  const margin = span * 0.05;
  let na = a;
  if (t < a + margin) na = t - margin;
  else if (t > b - margin) na = t - span + margin;
  na = clamp(na, 0, Math.max(0, duration - span));
  return [na, na + span];
}

/** Zoom by `factor` (<1 zooms in) keeping `t` at the same place on screen. Span stays 0.05s..duration. */
export function zoomAround(view: View, t: number, factor: number, duration: number): View {
  const [a, b] = view;
  const span = clamp((b - a) * factor, Math.min(0.05, duration), duration);
  const frac = b > a ? (t - a) / (b - a) : 0.5;
  const na = clamp(t - frac * span, 0, duration - span);
  return [na, na + span];
}

/** A view showing [s, e] with a little room either side. */
export function viewFor(s: number, e: number, duration: number): View {
  const pad = Math.max(0.02, (e - s) * 0.15);
  const span = clamp(e - s + 2 * pad, Math.min(0.05, duration), duration);
  const na = clamp(s - pad, 0, duration - span);
  return [na, na + span];
}

/** The next hit after t (dir 1) or before t (dir -1), or null. */
export function nextOnset(onsets: number[], t: number, dir: 1 | -1): number | null {
  const eps = 1e-3;
  if (dir > 0) return onsets.find((o) => o > t + eps) ?? null;
  for (let i = onsets.length - 1; i >= 0; i--) if (onsets[i] < t - eps) return onsets[i];
  return null;
}

/** Which of n items to show when only `fit` fit, keeping `sel` (index or -1) in view. */
export function listWindow(n: number, fit: number, sel: number): { start: number; end: number } {
  if (n <= fit) return { start: 0, end: n };
  const f = Math.max(1, fit);
  const start = sel < 0 ? 0 : clamp(sel - Math.floor(f / 2), 0, n - f);
  return { start, end: start + f };
}

/** A pending region from s/e marks, ordered, or null until both are set and it's long enough. */
export function markRegion(mark: { start?: number; end?: number }): [number, number] | null {
  if (mark.start === undefined || mark.end === undefined) return null;
  const s = Math.min(mark.start, mark.end), e = Math.max(mark.start, mark.end);
  return e - s > 0.02 ? [s, e] : null;
}
