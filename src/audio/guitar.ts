// The pad electric guitar: Karplus-Strong strings, strummed, through one amp per pad.
// The string synthesis and voicing are pure (Float32Array in, Float32Array out) so they can
// be tested without Web Audio; `buildGuitar` wires the amp (drive → EQ → cab → comp) in a context.
import { Chord, Note } from 'tonal';
import type { InstrumentId } from '../types';

export type GuitarTone = 'clean' | 'crunch' | 'lead';

/** Instrument ids that are guitars, and the tone each plays. */
export const GUITAR_TONE: Partial<Record<InstrumentId, GuitarTone>> = {
  guitar: 'clean', 'guitar-crunch': 'crunch', 'guitar-lead': 'lead',
};
export const isGuitar = (id: InstrumentId) => id in GUITAR_TONE;

/** Per-render options a guitar kit can set. */
export interface GuitarRenderOpts { palmMute?: boolean }

interface ToneSpec {
  /** gain into the drive stage, and how hard the drive curve bends */
  pre: number; drive: number;
  /** mid hump and cab low-pass */
  midHz: number; midDb: number; cabHz: number;
  /** string feedback (sustain) and pick brightness */
  decay: number; bright: number;
  /** strum spread between strings, seconds */
  spread: number;
  /** vibrato on held notes: [rate Hz, depth cents, delay s] */
  vibrato?: [number, number, number];
}

export const TONES: Record<GuitarTone, ToneSpec> = {
  clean: { pre: 1.3, drive: 1.6, midHz: 800, midDb: 2, cabHz: 5500, decay: 0.9975, bright: 0.65, spread: 0.014 },
  crunch: { pre: 4, drive: 5, midHz: 900, midDb: 5, cabHz: 4200, decay: 0.998, bright: 0.6, spread: 0.009 },
  lead: { pre: 8, drive: 9, midHz: 1000, midDb: 6, cabHz: 4500, decay: 0.9992, bright: 0.6, spread: 0.009, vibrato: [5.5, 18, 0.35] },
};

/** Palm mute: the picking hand damps the strings, so notes are short, dark and chunky. */
export const PALM_MUTE = { decay: 0.982, bright: 0.3, cabScale: 0.6, spread: 0.005, fade: 0.35 } as const;

// ---------- voicing ----------

const E2 = 40;
/** Highest note a voicing reaches (around the 12th fret on the high E string). */
export const GUITAR_TOP = 79;
/** Below this only roots, fifths and octaves are allowed (thirds down there are mud). */
export const MUD_LINE = 52;

/** Root of a guitar shape: the chord root between E2 and D#3, like the low E / A string. */
export const guitarRoot = (pc: number) => E2 + ((pc - 4 + 12) % 12);

/** Root-fifth-octave power chord on a root pitch class (works for any chord quality). */
export function powerChord(rootPc: number): number[] {
  const r = guitarRoot(rootPc);
  return [r, r + 7, r + 12];
}

/**
 * A six-string-style voicing for a chord symbol: root (and fifth) low, octave, then the
 * colour tones (3rd, 7th, 9th, sus) above the octave, doubled up to at most six strings.
 * Thirds and other close intervals never sit below MUD_LINE.
 */
export function guitarVoicing(symbol: string): number[] {
  const c = Chord.get(symbol);
  const rootPc = Note.chroma(c.tonic ?? c.notes[0] ?? 'C') ?? 0;
  const r = guitarRoot(rootPc);
  const ivs = [...new Set(c.notes.map((n) => (((Note.chroma(n) ?? 0) - rootPc) % 12 + 12) % 12))];
  const hasFifth = ivs.includes(7);
  const colour = ivs.filter((iv) => iv !== 0 && iv !== 7).sort((a, b) => a - b);
  const notes = new Set<number>([r, r + 12]);
  if (hasFifth) notes.add(r + 7);
  for (const iv of colour) notes.add(r + 12 + iv);
  // double the fifth and the root up top until there are six strings, within reach
  for (const extra of [hasFifth ? r + 19 : null, r + 24]) {
    if (extra !== null && notes.size < 6 && extra <= GUITAR_TOP) notes.add(extra);
  }
  return [...notes].sort((a, b) => a - b).slice(0, 6);
}

// ---------- strings ----------

/** Downstroke strum: string i (low → high) starts `i * spread` late, with a little human jitter. */
export function strumOffsets(n: number, spread: number): number[] {
  return Array.from({ length: n }, (_, i) => i * spread * (1 + 0.25 * Math.sin(i * 12.9898)));
}

/** Per-string level and pick brightness, so the strings don't sound stamped out of one mould. */
export const stringGain = (i: number) => 0.82 + 0.18 * Math.abs(Math.sin(i * 78.233));
export const stringBright = (bright: number, i: number) => Math.min(0.95, bright * (0.85 + 0.3 * Math.abs(Math.sin(i * 4.1414))));

/** Karplus-Strong plucked string as raw samples (allpass-tuned so high notes stay in tune). */
export function ksString(sr: number, f: number, len: number, decay: number, bright: number, rand = Math.random): Float32Array {
  const n = Math.ceil(len * sr), y = new Float32Array(n);
  const period = sr / f - 0.5; // the averaging filter adds half a sample
  const N = Math.max(2, Math.floor(period - 0.1)), frac = period - N;
  const C = (1 - frac) / (1 + frac); // first-order allpass for the fractional delay
  const line = new Float32Array(N);
  let lp = 0;
  for (let i = 0; i < N; i++) { lp += bright * (rand() * 2 - 1 - lp); line[i] = lp; } // the pick: a filtered noise burst
  let idx = 0, prev = 0, apX = 0, apY = 0;
  for (let i = 0; i < n; i++) {
    const cur = line[idx];
    const avg = decay * 0.5 * (cur + prev); prev = cur;
    const ap = C * avg + apX - C * apY; apX = avg; apY = ap;
    line[idx] = ap; y[i] = cur;
    idx = idx + 1 === N ? 0 : idx + 1;
  }
  return y;
}

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * All strings of one pad mixed into one signal: strummed low → high, each with its own level
 * and brightness, normalised so a full chord drives the amp about as hard as a single note.
 */
export function strumMix(notes: number[], sr: number, len: number, tone: GuitarTone, o: GuitarRenderOpts = {}, rand = Math.random): Float32Array {
  const t = TONES[tone];
  const decay = o.palmMute ? PALM_MUTE.decay : (notes.some((m) => m > 67) ? t.decay - 0.0015 : t.decay);
  const bright = o.palmMute ? PALM_MUTE.bright : t.bright;
  const spread = o.palmMute ? PALM_MUTE.spread : t.spread;
  const sorted = [...notes].sort((a, b) => a - b);
  const offs = strumOffsets(sorted.length, spread);
  const out = new Float32Array(Math.ceil(len * sr));
  const norm = 1 / Math.sqrt(Math.max(1, sorted.length));
  sorted.forEach((m, i) => {
    const start = Math.floor(offs[i] * sr);
    const s = ksString(sr, hz(m), len - offs[i], decay, stringBright(bright, i), rand);
    const g = stringGain(i) * norm;
    for (let k = 0; k < s.length && start + k < out.length; k++) out[start + k] += s[k] * g;
  });
  if (o.palmMute) {
    // the hand on the strings: a fast fade on top of the damped strings
    const fade = PALM_MUTE.fade * sr;
    for (let k = 0; k < out.length; k++) out[k] *= Math.exp(-k / fade);
  }
  return out;
}

/** Soft-clip drive curve, normalised so its output stays within ±1. */
export function driveCurve(k: number): Float32Array {
  const c = new Float32Array(1024);
  for (let i = 0; i < c.length; i++) { const x = (i / (c.length - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); }
  return c;
}

// ---------- amp ----------

/** Strings → drive → high-pass → mid hump → cab → compressor → `out`, inside an offline render. */
export function buildGuitar(ctx: BaseAudioContext, notes: number[], tone: GuitarTone, out: AudioNode, len: number, o: GuitarRenderOpts = {}) {
  const t = TONES[tone];
  const mix = strumMix(notes, ctx.sampleRate, len, tone, o);
  const buf = ctx.createBuffer(1, mix.length, ctx.sampleRate);
  buf.getChannelData(0).set(mix);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const pre = ctx.createGain(); pre.gain.value = t.pre;
  const ws = ctx.createWaveShaper(); ws.curve = driveCurve(t.drive); ws.oversample = '4x';
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 75;
  const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = t.midHz; mid.Q.value = 0.8; mid.gain.value = t.midDb;
  const cab = ctx.createBiquadFilter(); cab.type = 'lowpass'; cab.Q.value = 0.9;
  cab.frequency.value = t.cabHz * (o.palmMute ? PALM_MUTE.cabScale : 1);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = tone === 'clean' ? -18 : -24; comp.ratio.value = tone === 'clean' ? 3 : 6;
  comp.attack.value = 0.005; comp.release.value = 0.15;
  src.connect(pre).connect(ws).connect(hp).connect(mid).connect(cab).connect(comp).connect(out);
  if (t.vibrato && !o.palmMute) {
    // vibrato on held notes, eased in after the pick like a player's hand
    const [rate, cents, delay] = t.vibrato;
    const lfo = ctx.createOscillator(); lfo.frequency.value = rate;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, 0); depth.gain.setValueAtTime(0, delay); depth.gain.linearRampToValueAtTime(cents, delay + 0.4);
    lfo.connect(depth).connect(src.detune);
    lfo.start(0); lfo.stop(len);
  }
  src.start(0);
}
