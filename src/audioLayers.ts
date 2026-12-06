// Audio layers on the loop clock (ADR 0014): a take is exactly one loop long and starts at
// `startBeat`, so each loop pass plays it as at most two segments, wrapping round the loop end.
import type { AudioLayer } from './types';

export interface Segment {
  /** where in the loop the segment starts (beats) */
  atBeat: number;
  /** where in the take it starts (beats) */
  offsetBeats: number;
  beats: number;
}

/** The segments one loop pass of `L` beats plays, for a take starting at `startBeat`. */
export function audioSegments(startBeat: number, L: number): Segment[] {
  const s = ((startBeat % L) + L) % L;
  if (s < 1e-6 || L - s < 1e-6) return [{ atBeat: 0, offsetBeats: 0, beats: L }];
  // loop start: the end of the take (recorded after the loop wrapped), then the take from its top
  return [{ atBeat: 0, offsetBeats: L - s, beats: s }, { atBeat: s, offsetBeats: 0, beats: L - s }];
}

/** Short fades at every segment edge so cuts never click. */
const FADE = 0.004;

/**
 * Schedule the segments of one loop pass (starting at ctx time `cycleStart`) that begin in
 * [from, to). Returns the sources, so a stop can silence them.
 */
export function playAudioPass(o: {
  ctx: BaseAudioContext; buf: AudioBuffer; dest: AudioNode; layer: AudioLayer;
  cycleStart: number; L: number; spb: number; from?: number; to?: number;
}): AudioBufferSourceNode[] {
  const out: AudioBufferSourceNode[] = [];
  for (const seg of audioSegments(o.layer.startBeat, o.L)) {
    const when = o.cycleStart + seg.atBeat * o.spb;
    if (when < (o.from ?? -Infinity) || when >= (o.to ?? Infinity)) continue;
    const offset = seg.offsetBeats * o.spb;
    const dur = Math.min(seg.beats * o.spb, o.buf.duration - offset);
    if (dur <= FADE * 2) continue;
    const src = o.ctx.createBufferSource();
    src.buffer = o.buf;
    const g = o.ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(1, when + FADE);
    g.gain.setValueAtTime(1, when + dur - FADE);
    g.gain.linearRampToValueAtTime(0, when + dur);
    src.connect(g).connect(o.dest);
    src.start(when, offset, dur);
    out.push(src);
  }
  return out;
}

// ---------- live bookkeeping (used by controller.ts and vocals.ts) ----------

/** Layers not to play back right now (the one being recorded into). */
export const silencedAudioLayers = new Set<string>();

const live = new Set<AudioBufferSourceNode>();

export function trackLive(srcs: AudioBufferSourceNode[]) {
  for (const s of srcs) { live.add(s); s.onended = () => live.delete(s); }
}

/** Stop every audio layer source (transport stop). */
export function stopAudioLayers() {
  for (const s of live) { try { s.stop(); } catch { /* not started */ } }
  live.clear();
}
