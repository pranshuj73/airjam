// Audio engine: buses, voices, choke groups, live parameters.
// Pads are plain Web Audio buffer sources started straight from the key handler (#3).
import type { GridIndex, Kit, LiveParam, PadSettings } from '../types';
import { instrumentPlayback, makeImpulse } from './synth';

/** Release for voices without their own (drums, chops). */
const DEFAULT_RELEASE = 0.03;

/** A mix bus: input → low-pass → gain → out, with a post-filter FX send. */
export class Bus {
  readonly input: GainNode;
  readonly filter: BiquadFilterNode;
  readonly gain: GainNode;
  readonly send: GainNode;
  constructor(ctx: BaseAudioContext, out: AudioNode, fx: AudioNode) {
    this.input = ctx.createGain();
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 20000;
    this.gain = ctx.createGain();
    this.send = ctx.createGain();
    this.send.gain.value = 0;
    this.input.connect(this.filter).connect(this.gain).connect(out);
    this.filter.connect(this.send).connect(fx);
  }
  set(param: 'volume' | 'filter' | 'fx', v: number, t: number) {
    if (param === 'volume') this.gain.gain.setTargetAtTime(v, t, 0.02);
    if (param === 'filter') this.filter.frequency.setTargetAtTime(filterHz(v), t, 0.02);
    if (param === 'fx') this.send.gain.setTargetAtTime(v, t, 0.03);
  }
  dispose() { this.input.disconnect(); this.filter.disconnect(); this.gain.disconnect(); this.send.disconnect(); }
}

/** 0..1 → 80Hz..20kHz, exponential. */
export const filterHz = (v: number) => 80 * Math.pow(250, Math.min(1, Math.max(0, v)));

/** Shared FX return: delay + reverb, fed by every bus's send. */
function buildFx(ctx: BaseAudioContext, out: AudioNode, bpm: number) {
  const input = ctx.createGain();
  const delay = ctx.createDelay(2);
  delay.delayTime.value = (60 / bpm) * 0.75;
  const fb = ctx.createGain(); fb.gain.value = 0.35;
  const verb = ctx.createConvolver(); verb.buffer = makeImpulse(ctx);
  const ret = ctx.createGain(); ret.gain.value = 0.8;
  input.connect(delay); delay.connect(fb).connect(delay); delay.connect(ret);
  input.connect(verb).connect(ret);
  ret.connect(out);
  return { input, delay };
}

interface Voice {
  src: AudioBufferSourceNode;
  env: GainNode;
  melodic: boolean;
  basePitch: number;
  grid: GridIndex;
  choke: number | null;
  /** release time (s) on key-up */
  release?: number;
}

export interface TriggerOpts {
  grid: GridIndex;
  when?: number;
  /** bus to play through instead of the grid bus (layer playback) */
  bus?: Bus;
  gainMul?: number;
  /** auto-release after this many seconds (hold pads in playback) */
  holdFor?: number;
}

/** Graph that can be built on a live or an offline context (for rendering). */
export class Graph {
  readonly master: Bus;
  readonly grids: [Bus, Bus];
  readonly layerBuses = new Map<string, Bus>();
  readonly out: GainNode;
  private fx: { input: GainNode; delay: DelayNode };
  private voices = new Set<Voice>();
  /** semitone offsets */
  pitch = 0;
  keyShift = 0;

  constructor(readonly ctx: BaseAudioContext, bpm: number) {
    this.out = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.1;
    this.out.connect(limiter).connect(ctx.destination);
    this.fx = buildFx(ctx, this.out, bpm);
    this.master = new Bus(ctx, this.out, this.fx.input);
    this.grids = [new Bus(ctx, this.master.input, this.fx.input), new Bus(ctx, this.master.input, this.fx.input)];
  }

  setBpm(bpm: number) { this.fx.delay.delayTime.setTargetAtTime((60 / bpm) * 0.75, this.ctx.currentTime, 0.05); }

  layerBus(layerId: string, grid: GridIndex): Bus {
    const key = `${layerId}:${grid}`;
    let b = this.layerBuses.get(key);
    if (!b) { b = new Bus(this.ctx, this.grids[grid].input, this.fx.input); this.layerBuses.set(key, b); }
    return b;
  }

  private rate(v: { melodic: boolean; basePitch: number }) {
    return Math.pow(2, (v.basePitch + this.pitch + (v.melodic ? this.keyShift : 0)) / 12);
  }

  trigger(kit: Kit, buf: AudioBuffer | null, pad: PadSettings, o: TriggerOpts): Voice | null {
    if (!buf) return null;
    const ctx = this.ctx;
    const when = Math.max(o.when ?? 0, ctx.currentTime);
    if (pad.choke !== null) {
      for (const v of this.voices) if (v.choke === pad.choke && v.grid === o.grid) this.stopVoice(v, when, 0.01);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const melodic = kit.kind === 'melodic';
    const voice: Voice = { src, env: ctx.createGain(), melodic, basePitch: pad.pitch, grid: o.grid, choke: pad.choke };
    src.playbackRate.value = this.rate(voice);
    voice.env.gain.value = pad.gain * (o.gainMul ?? 1);
    const pan = ctx.createStereoPanner();
    pan.pan.value = pad.pan;
    src.connect(voice.env).connect(pan).connect((o.bus ?? this.grids[o.grid]).input);
    const info = melodic ? instrumentPlayback(kit.instrument) : null;
    voice.release = info?.release ?? DEFAULT_RELEASE;
    if (info?.sustain === 'sustain') {
      if (pad.mode === 'hold') {
        // sustain while held: loop the steady part of the note until release
        src.loop = true; src.loopStart = info.loop[0]; src.loopEnd = info.loop[1];
      } else {
        // one-shot on a sustaining sound: play to the loop end, then release
        this.stopVoice(voice, when + info.loop[1] / src.playbackRate.value);
      }
    }
    src.start(when);
    if (o.holdFor !== undefined) this.stopVoice(voice, when + o.holdFor);
    this.voices.add(voice);
    src.onended = () => { this.voices.delete(voice); pan.disconnect(); };
    return voice;
  }

  stopVoice(v: Voice, when = this.ctx.currentTime, fade = v.release ?? DEFAULT_RELEASE) {
    const g = v.env.gain;
    g.cancelScheduledValues(when);
    g.setValueAtTime(g.value, when);
    // exponential-ish release; setTarget never quite reaches 0, so stop after ~5 time constants
    g.setTargetAtTime(0, when, fade / 5);
    try { v.src.stop(when + fade + 0.01); } catch { /* already stopped */ }
  }

  /** Re-pitch voices that are already sounding. */
  retune(when = this.ctx.currentTime) {
    for (const v of this.voices) v.src.playbackRate.setValueAtTime(this.rate(v), when);
  }

  stopAll() { for (const v of this.voices) this.stopVoice(v); }
}

export type LiveValues = Record<LiveParam, number>;
export const DEFAULT_LIVE: LiveValues = { volume: 0.85, filter: 1, pitch: 0.5, key: 0.5, fx: 0 };

/** The realtime engine: one AudioContext + Graph, with recording output. */
export class Engine {
  ctx: AudioContext;
  graph: Graph;
  readonly buffers = new Map<string, (AudioBuffer | null)[]>();
  private recordDest: MediaStreamAudioDestinationNode;

  constructor(bpm: number) {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.graph = new Graph(this.ctx, bpm);
    this.recordDest = this.ctx.createMediaStreamDestination();
    this.graph.out.connect(this.recordDest);
  }

  async resume() { if (this.ctx.state !== 'running') await this.ctx.resume(); }

  get stream() { return this.recordDest.stream; }

  latencyMs() {
    return ((this.ctx.baseLatency ?? 0) + (this.ctx.outputLatency ?? 0)) * 1000;
  }
}
