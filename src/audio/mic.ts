// The microphone: open a device, clean it (RNNoise or the browser's own suppression), meter it,
// optionally monitor it through the vocal channel, and capture raw PCM on the context clock.
// the library extends AudioWorkletNode at load time, so it's imported on first use (keeps
// startup light and lets modules that import this one load outside a browser, e.g. in tests)
const rnnoiseLib = () => import('@sapphi-red/web-noise-suppressor');
import rnnoiseWorkletUrl from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';
import rnnoiseWasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import rnnoiseSimdWasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';
import type { CleanLevel } from '../types';
import type { Chunk } from '../vocalMath';

/** RNNoise works on 480-frame (10 ms) blocks at 48 kHz: its output lags the input by about this. */
const RNNOISE_DELAY = 480 / 48000 + 128 / 48000;

/** A clear message for a getUserMedia failure. */
export function micErrorMessage(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Microphone blocked. Allow mic access for this site in the browser (the icon in the address bar), then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone found. Plug one in, or pick another input.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'The microphone is busy or failed to start. Close other apps using it and try again.';
  if (!navigator.mediaDevices?.getUserMedia) return 'This browser can\'t record here. Use Chrome or Firefox on localhost or HTTPS.';
  return `Couldn't open the microphone (${name ?? 'unknown error'}).`;
}

/** Audio inputs, labelled once the user has granted mic access. */
export async function listInputs(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
}

// ---------- worklets ----------

/** Raw PCM capture: posts mono blocks of ~2048 frames, each stamped with its context frame. */
const CAPTURE_SRC = `
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(2048); this.n = 0; this.start = 0; this.on = true;
    this.port.onmessage = (e) => { if (e.data === 'stop') { this.flush(); this.on = false; this.port.postMessage('done'); } };
  }
  flush() {
    if (!this.n) return;
    const data = this.buf.slice(0, this.n);
    this.port.postMessage({ frame: this.start, data }, [data.buffer]);
    this.n = 0;
  }
  process(inputs) {
    if (!this.on) return false;
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    if (this.n === 0) this.start = currentFrame;
    if (this.n + ch.length > this.buf.length) { this.flush(); this.start = currentFrame; }
    this.buf.set(ch, this.n); this.n += ch.length;
    return true;
  }
}
registerProcessor('airjam-capture', CaptureProcessor);
`;

const loaded = new WeakMap<BaseAudioContext, Map<string, Promise<void>>>();
function addModuleOnce(ctx: AudioContext, key: string, url: () => string): Promise<void> {
  let m = loaded.get(ctx);
  if (!m) { m = new Map(); loaded.set(ctx, m); }
  let p = m.get(key);
  if (!p) { p = ctx.audioWorklet.addModule(url()); m.set(key, p); }
  return p;
}
const captureUrl = () => URL.createObjectURL(new Blob([CAPTURE_SRC], { type: 'text/javascript' }));

let rnnoiseWasm: Promise<ArrayBuffer> | null = null;

// ---------- the mic ----------

export interface Capture {
  /** stop capturing; resolves with everything captured */
  stop(): Promise<Chunk[]>;
  /** chunks so far (live view) */
  readonly chunks: Chunk[];
}

export class Mic {
  /** seconds from sound at the mic to it reaching the capture worklet */
  readonly latency: number;
  /** a note about how cleaning actually ended up (e.g. a fallback), or null */
  readonly note: string | null;
  readonly analyser: AnalyserNode;
  private readonly out: GainNode;
  private readonly monitorGain: GainNode;
  private readonly nodes: AudioNode[] = [];

  private constructor(
    readonly ctx: AudioContext,
    private readonly stream: MediaStream,
    readonly clean: CleanLevel,
    o: { latency: number; note: string | null; chainOut: AudioNode; nodes: AudioNode[]; monitorDest: AudioNode },
  ) {
    this.latency = o.latency; this.note = o.note; this.nodes = o.nodes;
    this.out = ctx.createGain();
    o.chainOut.connect(this.out);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.out.connect(this.analyser);
    this.monitorGain = ctx.createGain();
    this.monitorGain.gain.value = 0;
    this.out.connect(this.monitorGain).connect(o.monitorDest);
  }

  /**
   * Open the input. `clean` light/strong use RNNoise, which needs a 48 kHz context; otherwise
   * (or if it fails to load) the browser's own suppression is used and `note` says so.
   */
  static async open(ctx: AudioContext, o: { deviceId?: string; clean: CleanLevel; monitorDest: AudioNode }): Promise<Mic> {
    let clean = o.clean;
    let note: string | null = null;
    if ((clean === 'light' || clean === 'strong') && ctx.sampleRate !== 48000) {
      clean = 'browser';
      note = `RNNoise needs 48 kHz audio and this device runs at ${ctx.sampleRate / 1000} kHz, so the browser's noise suppression is used instead.`;
    }
    const browser = clean === 'browser';
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: o.deviceId ? { exact: o.deviceId } : undefined,
        channelCount: 1,
        // our own cleaning wants the raw signal; call-style processing also pumps on singing
        echoCancellation: browser, noiseSuppression: browser, autoGainControl: browser,
      },
    });
    const track = stream.getAudioTracks()[0];
    const settings = track?.getSettings() as MediaTrackSettings & { latency?: number };
    let latency = typeof settings?.latency === 'number' ? settings.latency : 0.01;
    const src = ctx.createMediaStreamSource(stream);
    const nodes: AudioNode[] = [src];
    let chainOut: AudioNode = src;
    if (clean === 'light' || clean === 'strong') {
      try {
        const { loadRnnoise, RnnoiseWorkletNode } = await rnnoiseLib();
        rnnoiseWasm ??= loadRnnoise({ url: rnnoiseWasmUrl, simdUrl: rnnoiseSimdWasmUrl });
        const [wasmBinary] = await Promise.all([rnnoiseWasm, addModuleOnce(ctx, 'rnnoise', () => rnnoiseWorkletUrl)]);
        const rn = new RnnoiseWorkletNode(ctx, { maxChannels: 1, wasmBinary });
        src.connect(rn);
        nodes.push(rn);
        chainOut = rn;
        latency += RNNOISE_DELAY;
      } catch (err) {
        console.error(err);
        rnnoiseWasm = null;
        note = 'RNNoise failed to load, so the mic is uncleaned. Try the browser cleaning option.';
        clean = 'off';
      }
    }
    return new Mic(ctx, stream, clean, { latency, note, chainOut, nodes, monitorDest: o.monitorDest });
  }

  /** Hear the (cleaned) mic through the vocal channel. */
  setMonitor(on: boolean) {
    this.monitorGain.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.02);
  }

  /** Peak level of the last ~20 ms, 0..1. */
  peak(): number {
    const a = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(a);
    let p = 0;
    for (let i = 0; i < a.length; i++) p = Math.max(p, Math.abs(a[i]));
    return p;
  }

  /** Start capturing raw PCM (after cleaning), stamped with context frames. */
  async capture(): Promise<Capture> {
    await addModuleOnce(this.ctx, 'capture', captureUrl);
    const node = new AudioWorkletNode(this.ctx, 'airjam-capture', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
      channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers',
    });
    // a worklet only runs while it's pulled: route it to the output at zero gain
    const sink = this.ctx.createGain();
    sink.gain.value = 0;
    this.out.connect(node).connect(sink).connect(this.ctx.destination);
    const chunks: Chunk[] = [];
    let done: () => void = () => {};
    const finished = new Promise<void>((r) => { done = r; });
    node.port.onmessage = (e) => {
      if (e.data === 'done') return done();
      chunks.push(e.data as Chunk);
    };
    return {
      chunks,
      stop: async () => {
        node.port.postMessage('stop');
        await Promise.race([finished, new Promise((r) => setTimeout(r, 300))]);
        this.out.disconnect(node);
        node.disconnect(); sink.disconnect();
        return chunks;
      },
    };
  }

  close() {
    for (const n of this.nodes) n.disconnect();
    for (const n of this.nodes) if ('destroy' in n && typeof n.destroy === 'function') (n as { destroy(): void }).destroy();
    this.out.disconnect();
    this.monitorGain.disconnect();
    for (const t of this.stream.getTracks()) t.stop();
  }
}
