// Pure helpers for vocal takes: alignment to the loop clock, stitching captured chunks, the
// room-tone gate, and take bookkeeping. No Web Audio here, so it is all unit-testable.

/** A block of captured mono PCM and the context frame its first sample was captured at. */
export interface Chunk { frame: number; data: Float32Array }

/**
 * How late the mic hears what the singer meant to sing on a beat, in seconds. The singer sings
 * along to what they hear, which reaches them `heard` seconds after it was scheduled (the
 * calibrated offset when there is one, else the browser's output latency); their voice then
 * takes `mic` seconds (device + browser input, plus any denoiser look-ahead) to reach the
 * capture worklet.
 */
export function takeLag(o: { outputLatency: number; calibrated?: number; mic: number }): number {
  return Math.max(0, (o.calibrated ?? o.outputLatency) + o.mic);
}

/**
 * Copy frames [start, start + length) out of the captured chunks. Gaps (frames that were never
 * captured, e.g. before capture started) come back as silence.
 */
export function extractFrames(chunks: Chunk[], start: number, length: number): Float32Array {
  const out = new Float32Array(Math.max(0, Math.round(length)));
  const s = Math.round(start);
  for (const c of chunks) {
    const from = Math.max(s, c.frame), to = Math.min(s + out.length, c.frame + c.data.length);
    if (to <= from) continue;
    out.set(c.data.subarray(from - c.frame, to - c.frame), from - s);
  }
  return out;
}

/** Every captured frame, start to end, as one array (and the frame it starts at). */
export function joinChunks(chunks: Chunk[]): { frame: number; data: Float32Array } {
  if (!chunks.length) return { frame: 0, data: new Float32Array(0) };
  const first = chunks[0].frame;
  const last = chunks[chunks.length - 1];
  return { frame: first, data: extractFrames(chunks, first, last.frame + last.data.length - first) };
}

export const dbToAmp = (db: number) => Math.pow(10, db / 20);
export const ampToDb = (a: number) => (a > 0 ? 20 * Math.log10(a) : -Infinity);

/** RMS level of a block in dBFS. */
export function rmsDb(data: Float32Array): number {
  if (!data.length) return -Infinity;
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
  return ampToDb(Math.sqrt(sum / data.length));
}

/**
 * Room tone: the level of the quietest stretch of a recording of "silence". Taking a low
 * percentile of 20 ms windows ignores the odd click or breath while learning.
 */
export function roomToneDb(data: Float32Array, sampleRate: number): number {
  const win = Math.max(1, Math.round(sampleRate * 0.02));
  const levels: number[] = [];
  for (let i = 0; i + win <= data.length; i += win) levels.push(rmsDb(data.subarray(i, i + win)));
  if (!levels.length) return rmsDb(data);
  levels.sort((a, b) => a - b);
  return levels[Math.floor(levels.length * 0.3)];
}

/** The gate opens this far above the learned room tone. */
export const GATE_MARGIN_DB = 6;
/** Gate threshold when no room tone was learned. */
export const DEFAULT_GATE_DB = -55;

/**
 * A soft noise gate for a finished take: below `thresholdDb` (measured in 10 ms windows) the
 * take is turned down by `depthDb`, with a short attack, a hold so word endings aren't
 * clipped, and a smooth release. Returns a new array.
 */
export function gateTake(data: Float32Array, sampleRate: number, thresholdDb: number, o: {
  depthDb?: number; attackMs?: number; holdMs?: number; releaseMs?: number;
} = {}): Float32Array {
  const floor = dbToAmp(-(o.depthDb ?? 30));
  const win = Math.max(1, Math.round(sampleRate * 0.01));
  const attack = Math.max(1, Math.round(sampleRate * (o.attackMs ?? 5) / 1000));
  const release = Math.max(1, Math.round(sampleRate * (o.releaseMs ?? 120) / 1000));
  const holdWins = Math.ceil((o.holdMs ?? 150) / 10);
  // per-window open/closed, with hold, and opening one window early so onsets aren't cut
  const nWin = Math.ceil(data.length / win);
  const open = new Uint8Array(nWin);
  let hold = 0;
  for (let w = 0; w < nWin; w++) {
    const loud = rmsDb(data.subarray(w * win, Math.min(data.length, (w + 1) * win))) >= thresholdDb;
    if (loud) hold = holdWins;
    open[w] = loud || hold > 0 ? 1 : 0;
    if (!loud && hold > 0) hold--;
  }
  for (let w = 0; w < nWin - 1; w++) if (open[w + 1]) open[w] = 1;
  const out = new Float32Array(data.length);
  let g = open[0] ? 1 : floor;
  const up = (1 - floor) / attack, down = (1 - floor) / release;
  for (let i = 0; i < data.length; i++) {
    const target = open[Math.floor(i / win)] ? 1 : floor;
    g = target > g ? Math.min(target, g + up) : Math.max(target, g - down);
    out[i] = data[i] * g;
  }
  return out;
}

/**
 * The frame range worth keeping in a free take: from just before the first sound above
 * `thresholdDb` to just after the last, padded by `padMs`. Null when it is all silence.
 */
export function trimRange(data: Float32Array, sampleRate: number, thresholdDb: number, padMs = 60): [start: number, end: number] | null {
  const win = Math.max(1, Math.round(sampleRate * 0.01));
  let first = -1, last = -1;
  for (let i = 0; i < data.length; i += win) {
    if (rmsDb(data.subarray(i, Math.min(data.length, i + win))) >= thresholdDb) {
      if (first < 0) first = i;
      last = Math.min(data.length, i + win);
    }
  }
  if (first < 0) return null;
  const pad = Math.round(sampleRate * padMs / 1000);
  return [Math.max(0, first - pad), Math.min(data.length, last + pad)];
}

/** "Vocal take 3" for the next take on a layer with `count` takes so far. */
export const takeName = (layerName: string, count: number) => `${layerName}: take ${count + 1}`;

/** The take list after deleting `id`, and which take should play next. */
export function dropTake(takes: string[], selected: string, id: string): { takes: string[]; selected: string | null } {
  const i = takes.indexOf(id);
  const rest = takes.filter((t) => t !== id);
  if (selected !== id) return { takes: rest, selected };
  return { takes: rest, selected: rest.length ? rest[Math.min(i, rest.length - 1)] : null };
}
