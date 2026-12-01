// Built-in sounds, rendered once to AudioBuffers with OfflineAudioContext.
// v1 ships self-synthesized kits (CC0 by construction). Sample-based CC0 kits
// from docs/research/cc0-sample-sources.md can be added as further kit sources.
import type { DrumKitId, InstrumentId } from '../types';

const SR = 44100;

async function render(seconds: number, build: (ctx: OfflineAudioContext) => void): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * SR), SR);
  build(ctx);
  return ctx.startRendering();
}

function noiseBuffer(ctx: BaseAudioContext, seconds: number) {
  const b = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/** Percussive envelope: exponential attack, then decays to silence. Use for drums and voices that die away (`decay`/`oneshot`). */
function env(ctx: BaseAudioContext, peak: number, attack: number, decay: number, t = 0) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + Math.max(attack, 0.001));
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

// ---------- drums ----------

interface DrumVoice { name: string; seconds: number; build: (ctx: OfflineAudioContext) => void; choke?: number; sidechain?: boolean }

function kick(f0: number, f1: number, decay: number, click = 0.3): DrumVoice['build'] {
  return (ctx) => {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(f0, 0);
    o.frequency.exponentialRampToValueAtTime(f1, 0.08);
    const g = env(ctx, 1, 0.002, decay);
    o.connect(g).connect(ctx.destination);
    o.start(0); o.stop(decay + 0.05);
    if (click) noiseHit(ctx, 3000, click, 0.01, 'highpass');
  };
}

function noiseHit(ctx: OfflineAudioContext, freq: number, peak: number, decay: number, type: BiquadFilterType, q = 0.7, t = 0) {
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx, decay + 0.1);
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  n.connect(f).connect(env(ctx, peak, 0.001, decay, t)).connect(ctx.destination);
  n.start(t);
}

function tone(ctx: OfflineAudioContext, freq: number, peak: number, decay: number, type: OscillatorType = 'sine', bend = 1) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(freq, 0);
  if (bend !== 1) o.frequency.exponentialRampToValueAtTime(freq * bend, decay);
  o.connect(env(ctx, peak, 0.001, decay)).connect(ctx.destination);
  o.start(0); o.stop(decay + 0.05);
}

const snare = (body: number, snap: number, decay: number): DrumVoice['build'] => (ctx) => {
  tone(ctx, body, 0.5, 0.1, 'triangle', 0.6);
  noiseHit(ctx, snap, 0.7, decay, 'highpass');
};
const hat = (decay: number, peak = 0.35): DrumVoice['build'] => (ctx) => noiseHit(ctx, 8000, peak, decay, 'highpass');
const clap: DrumVoice['build'] = (ctx) => {
  for (const t of [0, 0.012, 0.024]) noiseHit(ctx, 1500, 0.5, 0.02, 'bandpass', 1.2, t);
  noiseHit(ctx, 1500, 0.5, 0.18, 'bandpass', 1.2, 0.036);
};
const tom = (f: number): DrumVoice['build'] => (ctx) => tone(ctx, f, 0.8, 0.35, 'sine', 0.6);
const cowbell: DrumVoice['build'] = (ctx) => { tone(ctx, 540, 0.25, 0.3, 'square'); tone(ctx, 800, 0.25, 0.3, 'square'); };
const rim: DrumVoice['build'] = (ctx) => { tone(ctx, 1700, 0.5, 0.03, 'triangle'); noiseHit(ctx, 5000, 0.2, 0.02, 'bandpass', 2); };
const cymbal = (decay: number, freq = 6000): DrumVoice['build'] => (ctx) => {
  noiseHit(ctx, freq, 0.3, decay, 'highpass');
  for (const f of [3500, 5100, 6300]) tone(ctx, f, 0.03, decay * 0.7, 'square');
};
const shaker: DrumVoice['build'] = (ctx) => noiseHit(ctx, 6000, 0.3, 0.06, 'bandpass', 1.5);
const zap: DrumVoice['build'] = (ctx) => tone(ctx, 1600, 0.4, 0.15, 'sawtooth', 0.1);
const subdrop: DrumVoice['build'] = (ctx) => tone(ctx, 90, 0.9, 1.2, 'sine', 0.4);

const KITS: Record<DrumKitId, DrumVoice[]> = {
  'synth-808': [
    { name: 'Kick', seconds: 0.9, build: kick(160, 45, 0.8, 0.1), sidechain: true },
    { name: 'Snare', seconds: 0.4, build: snare(220, 1800, 0.22) },
    { name: 'Clap', seconds: 0.4, build: clap },
    { name: 'Rim', seconds: 0.2, build: rim },
    { name: 'Closed hat', seconds: 0.15, build: hat(0.05), choke: 1 },
    { name: 'Open hat', seconds: 0.6, build: hat(0.45), choke: 1 },
    { name: 'Shaker', seconds: 0.2, build: shaker },
    { name: 'Cowbell', seconds: 0.4, build: cowbell },
    { name: 'Tom low', seconds: 0.5, build: tom(100) },
    { name: 'Tom mid', seconds: 0.5, build: tom(150) },
    { name: 'Tom high', seconds: 0.5, build: tom(220) },
    { name: 'Crash', seconds: 1.6, build: cymbal(1.4) },
    { name: 'Ride', seconds: 1.0, build: cymbal(0.8, 9000) },
    { name: 'Zap', seconds: 0.3, build: zap },
    { name: 'Sub drop', seconds: 1.4, build: subdrop },
    { name: 'Kick short', seconds: 0.4, build: kick(200, 55, 0.25, 0.4), sidechain: true },
  ],
  'synth-acoustic': [
    { name: 'Kick', seconds: 0.5, build: kick(120, 55, 0.35, 0.5), sidechain: true },
    { name: 'Snare', seconds: 0.4, build: snare(190, 2500, 0.18) },
    { name: 'Snare ghost', seconds: 0.2, build: (c) => noiseHit(c, 2500, 0.25, 0.08, 'highpass') },
    { name: 'Rim', seconds: 0.2, build: rim },
    { name: 'Closed hat', seconds: 0.15, build: hat(0.04, 0.3), choke: 1 },
    { name: 'Pedal hat', seconds: 0.15, build: hat(0.07, 0.2), choke: 1 },
    { name: 'Open hat', seconds: 0.6, build: hat(0.35, 0.3), choke: 1 },
    { name: 'Shaker', seconds: 0.2, build: shaker },
    { name: 'Tom floor', seconds: 0.6, build: tom(85) },
    { name: 'Tom low', seconds: 0.5, build: tom(120) },
    { name: 'Tom high', seconds: 0.5, build: tom(180) },
    { name: 'Crash', seconds: 1.8, build: cymbal(1.6, 5000) },
    { name: 'Ride', seconds: 1.2, build: cymbal(1.0, 8000) },
    { name: 'Ride bell', seconds: 0.8, build: (c) => { tone(c, 1200, 0.2, 0.7, 'square'); tone(c, 1810, 0.1, 0.6, 'square'); } },
    { name: 'Clap', seconds: 0.4, build: clap },
    { name: 'Cowbell', seconds: 0.4, build: cowbell },
  ],
};

export const drumPadNames = (id: DrumKitId) => KITS[id].map((v) => v.name);
export const drumPadChokes = (id: DrumKitId) => KITS[id].map((v) => v.choke ?? null);
export const drumPadSidechain = (id: DrumKitId) => KITS[id].map((v) => !!v.sidechain);

export function renderDrumKit(id: DrumKitId): Promise<AudioBuffer[]> {
  return Promise.all(KITS[id].map((v) => render(v.seconds, v.build)));
}

// ---------- melodic instruments ----------

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * How a pad behaves while its key is held (see docs/research/sustain-and-release.md):
 * - `sustain`: attack, then a steady level that loops for as long as the key is held; release on key-up.
 * - `decay`: piano-like, keeps dying away while held; key-up damps it with a short release.
 * - `oneshot`: plays out regardless of the key (plucks, drums).
 */
export type Sustain = 'sustain' | 'decay' | 'oneshot';

/** How a rendered instrument buffer is played back. Only `sustain` voices have (and need) a loop region. */
export type Playback =
  | { sustain: 'sustain'; release: number; /** loop region [start, end] in seconds; the voice must be steady across it */ loop: [number, number] }
  | { sustain: 'decay' | 'oneshot'; release: number; loop?: undefined };

type InstrumentSpec = Playback & {
  name: string;
  /** octave the note-mode scale starts in */
  octave: number;
  seconds: number; level: number;
  voice: (ctx: OfflineAudioContext, freq: number, out: AudioNode, len: number) => void;
};

/** Attack to full, decay to a sustain level, then hold steady (the loop region lives in the hold). Use for `sustain` voices; `env` would die away under the loop. */
function adsr(ctx: BaseAudioContext, attack: number, decay: number, sustain: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, 0);
  g.gain.linearRampToValueAtTime(1, attack);
  g.gain.setTargetAtTime(sustain, attack, decay / 3);
  return g;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, f: number, out: AudioNode, len: number, detune = 0, gain = 1) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune;
  const g = ctx.createGain(); g.gain.value = gain;
  o.connect(g).connect(out); o.start(0); o.stop(len);
  return o;
}

function lowpass(ctx: BaseAudioContext, f: number, q = 0.7) {
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = f; lp.Q.value = q;
  return lp;
}

/** Slow vibrato on an oscillator's detune. Rate is chosen so whole cycles fit the loop. */
function vibrato(ctx: BaseAudioContext, targets: OscillatorNode[], rate: number, cents: number, len: number) {
  const lfo = ctx.createOscillator(); lfo.frequency.value = rate;
  const d = ctx.createGain(); d.gain.value = cents;
  lfo.connect(d); for (const t of targets) d.connect(t.detune);
  lfo.start(0); lfo.stop(len);
}


/** Karplus-Strong plucked string, computed sample by sample (allpass-tuned so high notes stay in tune). */
function pluckedString(ctx: BaseAudioContext, f: number, len: number, decay = 0.996, bright = 0.6): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.ceil(len * sr);
  const b = ctx.createBuffer(1, n, sr), y = b.getChannelData(0);
  const period = sr / f - 0.5; // averaging filter adds half a sample
  const N = Math.floor(period - 0.1), frac = period - N;
  const C = (1 - frac) / (1 + frac); // first-order allpass for the fractional delay
  const line = new Float32Array(N);
  let lp = 0;
  for (let i = 0; i < N; i++) { const r = Math.random() * 2 - 1; lp += bright * (r - lp); line[i] = lp; } // pick: filtered noise burst
  let idx = 0, prev = 0, apX = 0, apY = 0;
  for (let i = 0; i < n; i++) {
    const cur = line[idx];
    const avg = decay * 0.5 * (cur + prev); prev = cur;
    const ap = C * avg + apX - C * apY; apX = avg; apY = ap;
    line[idx] = ap; y[i] = cur;
    idx = idx + 1 === N ? 0 : idx + 1;
  }
  return b;
}

/** Soft-clip overdrive curve. */
function driveCurve(k: number) {
  const c = new Float32Array(1024);
  for (let i = 0; i < c.length; i++) { const x = (i / (c.length - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); }
  return c;
}

const INSTRUMENTS: Record<InstrumentId, InstrumentSpec> = {
  keys: {
    name: 'Electric keys', octave: 3, seconds: 3, level: 0.5, sustain: 'decay', release: 0.25,
    voice: (ctx, f, out, len) => {
      // 2-op FM electric piano
      const car = ctx.createOscillator(); car.frequency.value = f;
      const mod = ctx.createOscillator(); mod.frequency.value = f * 2;
      const mg = ctx.createGain(); mg.gain.setValueAtTime(f * 1.5, 0); mg.gain.exponentialRampToValueAtTime(f * 0.1, 1);
      mod.connect(mg).connect(car.frequency);
      car.connect(env(ctx, 1, 0.005, len - 0.1)).connect(out);
      car.start(0); mod.start(0); car.stop(len); mod.stop(len);
    },
  },
  pad: {
    name: 'Warm pad', octave: 3, seconds: 4, level: 0.25, sustain: 'sustain', release: 0.8, loop: [1.5, 3.5],
    voice: (ctx, f, out, len) => {
      const lp = lowpass(ctx, 600); lp.frequency.linearRampToValueAtTime(2200, 1.5);
      const g = adsr(ctx, 0.4, 0.3, 1);
      for (const d of [-7, 0, 7]) osc(ctx, 'sawtooth', f, lp, len, d);
      lp.connect(g).connect(out);
    },
  },
  strings: {
    name: 'Strings', octave: 3, seconds: 4, level: 0.22, sustain: 'sustain', release: 0.6, loop: [1.5, 3.5],
    voice: (ctx, f, out, len) => {
      const lp = lowpass(ctx, Math.min(f * 6, 5000));
      const g = adsr(ctx, 0.25, 0.4, 0.85);
      const os = [-12, -4, 4, 12].map((d) => osc(ctx, 'sawtooth', f, lp, len, d, 0.6));
      vibrato(ctx, os, 5, 6, len); // 5 Hz x 2 s loop = 10 whole cycles
      lp.connect(g).connect(out);
    },
  },
  organ: {
    name: 'Organ', octave: 3, seconds: 3, level: 0.22, sustain: 'sustain', release: 0.08, loop: [1, 2.5],
    voice: (ctx, f, out, len) => {
      const g = adsr(ctx, 0.01, 0.05, 1);
      // drawbars: 16', 8', 4', 2 2/3', 2'
      for (const [mul, a] of [[0.5, 0.6], [1, 1], [2, 0.6], [3, 0.35], [4, 0.3]]) osc(ctx, 'sine', f * mul, g, len, 0, a);
      g.connect(out);
    },
  },
  lead: {
    name: 'Synth lead', octave: 4, seconds: 3, level: 0.3, sustain: 'sustain', release: 0.2, loop: [1, 2.5],
    voice: (ctx, f, out, len) => {
      const lp = lowpass(ctx, f * 8, 4); lp.frequency.setValueAtTime(f * 14, 0); lp.frequency.setTargetAtTime(f * 6, 0.01, 0.15);
      const g = adsr(ctx, 0.01, 0.2, 0.8);
      const os = [osc(ctx, 'sawtooth', f, lp, len), osc(ctx, 'square', f, lp, len, 8, 0.5)];
      vibrato(ctx, os, 6, 10, len); // 6 Hz x 1.5 s loop = 9 whole cycles
      lp.connect(g).connect(out);
    },
  },
  supersaw: {
    name: 'Supersaw', octave: 3, seconds: 3, level: 0.18, sustain: 'sustain', release: 0.35, loop: [1, 2.5],
    voice: (ctx, f, out, len) => {
      const lp = lowpass(ctx, Math.min(f * 10, 9000));
      const g = adsr(ctx, 0.02, 0.3, 0.9);
      for (const d of [-25, -14, -6, 0, 6, 14, 25]) osc(ctx, 'sawtooth', f, lp, len, d, 0.5);
      lp.connect(g).connect(out);
    },
  },
  bass: {
    name: 'Synth bass', octave: 1, seconds: 1.5, level: 0.6, sustain: 'oneshot', release: 0.05,
    voice: (ctx, f, out, len) => {
      const lp = lowpass(ctx, f * 2, 6);
      lp.frequency.setValueAtTime(f * 12, 0); lp.frequency.exponentialRampToValueAtTime(f * 2, 0.25);
      osc(ctx, 'sawtooth', f, lp, len); osc(ctx, 'sine', f / 2, lp, len);
      lp.connect(env(ctx, 1, 0.005, len - 0.05)).connect(out);
    },
  },
  pluck: {
    name: 'Pluck', octave: 3, seconds: 1.5, level: 0.45, sustain: 'oneshot', release: 0.05,
    voice: (ctx, f, out, len) => {
      const lp = lowpass(ctx, f * 16);
      lp.frequency.setValueAtTime(f * 16, 0); lp.frequency.exponentialRampToValueAtTime(f * 1.5, 0.4);
      osc(ctx, 'square', f, lp, len);
      lp.connect(env(ctx, 1, 0.002, len - 0.1)).connect(out);
    },
  },
  guitar: {
    name: 'Electric guitar', octave: 2, seconds: 3, level: 0.35, sustain: 'decay', release: 0.12,
    voice: (ctx, f, out, len) => {
      // plucked string → overdrive → cab (band-limited, slight mid hump)
      const src = ctx.createBufferSource(); src.buffer = pluckedString(ctx, f, len, f > 400 ? 0.994 : 0.997);
      const pre = ctx.createGain(); pre.gain.value = 2.5;
      const ws = ctx.createWaveShaper(); ws.curve = driveCurve(4); ws.oversample = '4x';
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90;
      const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 900; mid.Q.value = 0.8; mid.gain.value = 4;
      const cab = lowpass(ctx, 4200, 0.9);
      src.connect(pre).connect(ws).connect(hp).connect(mid).connect(cab).connect(out);
      src.start(0);
    },
  },
};

export const INSTRUMENT_IDS = Object.keys(INSTRUMENTS) as InstrumentId[];
export const instrumentName = (id: InstrumentId) => INSTRUMENTS[id].name;
export const instrumentSustain = (id: InstrumentId) => INSTRUMENTS[id].sustain;
export const instrumentOctave = (id: InstrumentId) => INSTRUMENTS[id].octave;
export const instrumentPlayback = (id: InstrumentId): Playback => INSTRUMENTS[id];

const XFADE = 0.25;

/** Equal-power crossfade the end of the loop into the audio just before its start, so the loop seam is inaudible. */
function bakeLoop(buf: AudioBuffer, [ls, le]: [number, number]) {
  const sr = buf.sampleRate, n = Math.floor(XFADE * sr), s = Math.floor(ls * sr), e = Math.floor(le * sr);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      d[e - n + i] = d[e - n + i] * Math.cos(t * Math.PI / 2) + d[s - n + i] * Math.sin(t * Math.PI / 2);
    }
  }
}

/** Render one buffer per pad; each pad is a list of MIDI notes (a chord or one note). */
export function renderInstrumentPads(id: InstrumentId, pads: number[][]): Promise<AudioBuffer[]> {
  const spec = INSTRUMENTS[id];
  return Promise.all(pads.map(async (notes) => {
    const buf = await render(spec.seconds, (ctx) => {
      const out = ctx.createGain(); out.gain.value = spec.level / Math.sqrt(Math.max(1, notes.length));
      out.connect(ctx.destination);
      for (const m of notes) spec.voice(ctx, hz(m), out, spec.seconds);
    });
    if (spec.loop) bakeLoop(buf, spec.loop);
    return buf;
  }));
}

/** Metronome click buffers [accent, normal]. */
export function renderClicks(): Promise<AudioBuffer[]> {
  return Promise.all([1600, 1000].map((f) => render(0.05, (ctx) => tone(ctx, f, 0.5, 0.03, 'square'))));
}

/** Simple synthetic reverb impulse response. */
export function makeImpulse(ctx: BaseAudioContext, seconds = 2.2): AudioBuffer {
  const b = ctx.createBuffer(2, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  }
  return b;
}
