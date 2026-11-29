import type { Chop } from '../types';

const FADE = 0.008; // seconds

/** Cut a chop out of its decoded original, applying fade/reverse/normalize. */
export function sliceChop(ctx: BaseAudioContext, src: AudioBuffer, chop: Chop): AudioBuffer {
  const sr = src.sampleRate;
  const a = Math.max(0, Math.floor(Math.min(chop.start, chop.end) * sr));
  const b = Math.min(src.length, Math.floor(Math.max(chop.start, chop.end) * sr));
  const len = Math.max(1, b - a);
  const out = ctx.createBuffer(src.numberOfChannels, len, sr);
  let peak = 0;
  for (let c = 0; c < src.numberOfChannels; c++) {
    const d = out.getChannelData(c);
    d.set(src.getChannelData(c).subarray(a, a + len));
    if (chop.reverse) d.reverse();
    const f = Math.min(Math.floor(FADE * sr), Math.floor(len / 2));
    for (let i = 0; i < f; i++) {
      const g = i / f;
      if (chop.fadeIn) d[i] *= g;
      if (chop.fadeOut) d[len - 1 - i] *= g;
    }
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
  }
  if (chop.normalize && peak > 0) {
    const k = 0.9 / peak;
    for (let c = 0; c < out.numberOfChannels; c++) {
      const d = out.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] *= k;
    }
  }
  return out;
}

/** Downsample a buffer into min/max peaks for waveform drawing. */
export function peaks(buf: AudioBuffer, from: number, to: number, columns: number): Float32Array {
  const d = buf.getChannelData(0);
  const a = Math.max(0, Math.floor(from * buf.sampleRate));
  const b = Math.min(d.length, Math.floor(to * buf.sampleRate));
  const out = new Float32Array(columns * 2);
  const step = Math.max(1, (b - a) / columns);
  for (let x = 0; x < columns; x++) {
    let mn = 0, mx = 0;
    const s = Math.floor(a + x * step), e = Math.min(b, Math.floor(s + step));
    for (let i = s; i < e; i++) { const v = d[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
    out[x * 2] = mn; out[x * 2 + 1] = mx;
  }
  return out;
}
