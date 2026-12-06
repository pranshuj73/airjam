// Mix chain: shared delay + reverb returns, per-grid sends, and the output stage that keeps
// the master from ever clipping. Built on any context, so the realtime graph and offline
// renders sound the same.
import type { GridIndex, Mix } from '../types';
import { makeImpulse } from './synth';

export const DEFAULT_MIX: Mix = { reverb: [0.05, 0.2], delay: [0, 0.08] };
/** Projects saved before the mix existed had no sends: keep them sounding as they did. */
export const DRY_MIX: Mix = { reverb: [0, 0], delay: [0, 0] };
export const projectMix = (p: { mix?: Mix }): Mix => p.mix ?? DRY_MIX;

/** Dotted-eighth delay, the classic "sounds right at any tempo" echo. */
export const delaySeconds = (bpm: number) => (60 / bpm) * 0.75;

export interface FxReturns {
  /** feeds both delay and reverb (the live "fx" send) */
  input: GainNode;
  verbIn: GainNode;
  delayIn: GainNode;
  delay: DelayNode;
}

/** Shared FX return: a BPM-synced feedback delay and a generated-impulse reverb. */
export function buildFx(ctx: BaseAudioContext, out: AudioNode, bpm: number): FxReturns {
  const input = ctx.createGain();
  const verbIn = ctx.createGain();
  const delayIn = ctx.createGain();
  input.connect(verbIn);
  input.connect(delayIn);

  const delay = ctx.createDelay(2);
  delay.delayTime.value = delaySeconds(bpm);
  const fb = ctx.createGain(); fb.gain.value = 0.35;
  // darken repeats so they sit behind the dry sound
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 4500;
  delayIn.connect(delay); delay.connect(tone).connect(fb).connect(delay);

  const verb = ctx.createConvolver(); verb.buffer = makeImpulse(ctx);
  verbIn.connect(verb);

  const ret = ctx.createGain(); ret.gain.value = 0.8;
  tone.connect(ret); verb.connect(ret);
  ret.connect(out);
  return { input, verbIn, delayIn, delay };
}

/** Per-grid reverb and delay send levels, tapped after the grid's filter. */
export class GridSends {
  readonly verb: [GainNode, GainNode];
  readonly delay: [GainNode, GainNode];
  constructor(ctx: BaseAudioContext, taps: [AudioNode, AudioNode], fx: FxReturns) {
    const mk = (tap: AudioNode, to: AudioNode) => { const g = ctx.createGain(); g.gain.value = 0; tap.connect(g).connect(to); return g; };
    this.verb = [mk(taps[0], fx.verbIn), mk(taps[1], fx.verbIn)];
    this.delay = [mk(taps[0], fx.delayIn), mk(taps[1], fx.delayIn)];
  }
  set(mix: Mix, t: number) {
    for (const g of [0, 1] as GridIndex[]) {
      this.verb[g].gain.setTargetAtTime(clamp01(mix.reverb[g]), t, 0.03);
      this.delay[g].gain.setTargetAtTime(clamp01(mix.delay[g]), t, 0.03);
    }
  }
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/**
 * Soft ceiling: linear up to `knee`, then bends smoothly to exactly ±1. A WaveShaper clamps
 * input outside [-1, 1] to the curve ends, so the output can never exceed full scale.
 */
export function ceilingCurve(knee = 0.8, n = 4096): Float32Array {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee));
    c[i] = Math.sign(x) * Math.min(1, y);
  }
  return c;
}

/**
 * Output stage: glue compressor → fast limiter → soft ceiling → destination.
 * Returns the node that carries the final signal (tap it for recording).
 */
export function buildOutput(ctx: BaseAudioContext, input: AudioNode): AudioNode {
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -10; glue.knee.value = 8; glue.ratio.value = 3; glue.attack.value = 0.01; glue.release.value = 0.2;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.1;
  const ceiling = ctx.createWaveShaper();
  ceiling.curve = ceilingCurve();
  ceiling.oversample = '2x';
  input.connect(glue).connect(limiter).connect(ceiling).connect(ctx.destination);
  return ceiling;
}
