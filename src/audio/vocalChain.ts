// The vocal channel: takes and the mic monitor play through a high-pass and a compressor into
// the master, with their own reverb and delay sends. Built on any context, so live playback
// and offline renders sound the same.
import type { VocalMix } from '../types';

export const DEFAULT_VOCAL_MIX: VocalMix = { reverb: 0.15, delay: 0.06 };

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

export class VocalChannel {
  /** everything vocal enters here: audio layers and the live monitor */
  readonly input: GainNode;
  private readonly verb: GainNode;
  private readonly delay: GainNode;
  private readonly layers = new Map<string, GainNode>();

  constructor(private readonly ctx: BaseAudioContext, out: AudioNode, fx: { verbIn: AudioNode; delayIn: AudioNode }) {
    this.input = ctx.createGain();
    // rumble, handling noise and plosive thumps live below ~90 Hz
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 90; hp.Q.value = 0.7;
    // gentle vocal compression: evens out loud and quiet words
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -22; comp.knee.value = 8; comp.ratio.value = 4;
    comp.attack.value = 0.005; comp.release.value = 0.15;
    const makeup = ctx.createGain(); makeup.gain.value = 1.5;
    this.input.connect(hp).connect(comp).connect(makeup).connect(out);
    this.verb = ctx.createGain(); this.delay = ctx.createGain();
    this.verb.gain.value = DEFAULT_VOCAL_MIX.reverb; this.delay.gain.value = DEFAULT_VOCAL_MIX.delay;
    makeup.connect(this.verb).connect(fx.verbIn);
    makeup.connect(this.delay).connect(fx.delayIn);
  }

  /** The volume stage for one audio layer. */
  layer(id: string): GainNode {
    let g = this.layers.get(id);
    if (!g) { g = this.ctx.createGain(); g.connect(this.input); this.layers.set(id, g); }
    return g;
  }

  setSends(mix: VocalMix, t = this.ctx.currentTime) {
    this.verb.gain.setTargetAtTime(clamp01(mix.reverb), t, 0.03);
    this.delay.gain.setTargetAtTime(clamp01(mix.delay), t, 0.03);
  }
}
