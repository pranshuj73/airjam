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

function env(ctx: BaseAudioContext, peak: number, attack: number, decay: number, t = 0) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + Math.max(attack, 0.001));
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

// ---------- drums ----------

interface DrumVoice { name: string; seconds: number; build: (ctx: OfflineAudioContext) => void; choke?: number }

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
    { name: 'Kick', seconds: 0.9, build: kick(160, 45, 0.8, 0.1) },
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
    { name: 'Kick short', seconds: 0.4, build: kick(200, 55, 0.25, 0.4) },
  ],
  'synth-acoustic': [
    { name: 'Kick', seconds: 0.5, build: kick(120, 55, 0.35, 0.5) },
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

export function renderDrumKit(id: DrumKitId): Promise<AudioBuffer[]> {
  return Promise.all(KITS[id].map((v) => render(v.seconds, v.build)));
}

// ---------- melodic instruments ----------

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

interface InstrumentSpec { seconds: number; voice: (ctx: OfflineAudioContext, freq: number, out: AudioNode, len: number) => void; level: number }

const INSTRUMENTS: Record<InstrumentId, InstrumentSpec> = {
  keys: {
    seconds: 3, level: 0.5,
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
    seconds: 4, level: 0.25,
    voice: (ctx, f, out, len) => {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(600, 0); lp.frequency.linearRampToValueAtTime(2200, 1.5);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.linearRampToValueAtTime(1, 0.4); g.gain.setValueAtTime(1, len - 1); g.gain.linearRampToValueAtTime(0.0001, len);
      for (const d of [-7, 0, 7]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d;
        o.connect(lp); o.start(0); o.stop(len);
      }
      lp.connect(g).connect(out);
    },
  },
  bass: {
    seconds: 1.5, level: 0.6,
    voice: (ctx, f, out, len) => {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 6;
      lp.frequency.setValueAtTime(f * 12, 0); lp.frequency.exponentialRampToValueAtTime(f * 2, 0.25);
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const sub = ctx.createOscillator(); sub.frequency.value = f / 2;
      o.connect(lp); sub.connect(lp);
      lp.connect(env(ctx, 1, 0.005, len - 0.05)).connect(out);
      o.start(0); sub.start(0); o.stop(len); sub.stop(len);
    },
  },
  pluck: {
    seconds: 1.5, level: 0.45,
    voice: (ctx, f, out, len) => {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(f * 16, 0); lp.frequency.exponentialRampToValueAtTime(f * 1.5, 0.4);
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
      o.connect(lp).connect(env(ctx, 1, 0.002, len - 0.1)).connect(out);
      o.start(0); o.stop(len);
    },
  },
};

export const INSTRUMENT_NAMES: Record<InstrumentId, string> = { keys: 'Electric keys', pad: 'Warm pad', bass: 'Synth bass', pluck: 'Pluck' };

/** Render one buffer per pad; each pad is a list of MIDI notes (a chord or one note). */
export function renderInstrumentPads(id: InstrumentId, pads: number[][]): Promise<AudioBuffer[]> {
  const spec = INSTRUMENTS[id];
  return Promise.all(pads.map((notes) => render(spec.seconds, (ctx) => {
    const out = ctx.createGain(); out.gain.value = spec.level / Math.sqrt(Math.max(1, notes.length));
    out.connect(ctx.destination);
    for (const m of notes) spec.voice(ctx, hz(m), out, spec.seconds);
  })));
}

export const instrumentOctave = (id: InstrumentId) => (id === 'bass' ? 1 : 3);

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
