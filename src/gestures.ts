// Phase 2 gesture control (#7): left-hand finger count selects a parameter,
// right-hand openness sets its value (fist = 0, open palm = full).
// One-hand mode: the parameter is picked with keys (T / Y), the hand only sets the value.
import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { setLive } from './controller';
import { store, updateUi } from './store';
import { LIVE_PARAMS, type LiveParam } from './types';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const HOLD_MS = 150; // finger count must be stable this long
// fingertip-to-wrist distance relative to knuckle-to-wrist distance
const CLOSED_RATIO = 1.05; // ≈ fist
const OPEN_RATIO = 1.85; // ≈ flat open palm

/** 1€ filter for jitter-free continuous input. */
export class OneEuro {
  private x: number | null = null;
  private dx = 0;
  private t = 0;
  constructor(private minCutoff = 1.2, private beta = 0.02, private dCutoff = 1) {}
  private alpha(cut: number, dt: number) { const tau = 1 / (2 * Math.PI * cut); return 1 / (1 + tau / dt); }
  filter(x: number, tMs: number) {
    if (this.x === null) { this.x = x; this.t = tMs; return x; }
    const dt = Math.max(1e-3, (tMs - this.t) / 1000);
    this.t = tMs;
    this.dx += this.alpha(this.dCutoff, dt) * ((x - this.x) / dt - this.dx);
    this.x += this.alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt) * (x - this.x);
    return this.x;
  }
  reset() { this.x = null; }
}

const dist = (a: NormalizedLandmark, b: NormalizedLandmark) => Math.hypot(a.x - b.x, a.y - b.y);

export function fingerCount(lm: NormalizedLandmark[]): number {
  let n = 0;
  for (const [tip, pip] of [[8, 6], [12, 10], [16, 14], [20, 18]]) if (dist(lm[tip], lm[0]) > dist(lm[pip], lm[0]) * 1.1) n++;
  const size = dist(lm[0], lm[9]);
  if (dist(lm[4], lm[17]) > size && dist(lm[4], lm[5]) > size * 0.45) n++;
  return n;
}

/** How open the hand is: 0 = closed fist, 1 = open palm. */
export function openness(lm: NormalizedLandmark[]): number {
  let sum = 0;
  for (const [tip, mcp] of [[8, 5], [12, 9], [16, 13], [20, 17]]) sum += dist(lm[tip], lm[0]) / Math.max(1e-6, dist(lm[mcp], lm[0]));
  const ratio = sum / 4;
  return Math.min(1, Math.max(0, (ratio - CLOSED_RATIO) / (OPEN_RATIO - CLOSED_RATIO)));
}

/** Selector state machine with hysteresis: a count must hold for HOLD_MS. */
export class Selector {
  selected: LiveParam | null = null;
  private candidate = -1;
  private since = 0;
  update(count: number, now: number): LiveParam | null {
    if (count !== this.candidate) { this.candidate = count; this.since = now; }
    if (now - this.since >= HOLD_MS) {
      if (count === 0) this.selected = null;
      else if (count <= LIVE_PARAMS.length) this.selected = LIVE_PARAMS[count - 1];
    }
    return this.selected;
  }
}

/** Value hand: smoothed openness, absolute (fist = 0, open palm = 1). */
export class Intensity {
  private f = new OneEuro(1.0, 0.05);
  update(lm: NormalizedLandmark[] | null, now: number): number | null {
    if (!lm) { this.f.reset(); return null; }
    return Math.min(1, Math.max(0, this.f.filter(openness(lm), now)));
  }
}

let landmarker: HandLandmarker | null = null;
let stream: MediaStream | null = null;
let raf = 0;
export let lastHands: { left: NormalizedLandmark[] | null; right: NormalizedLandmark[] | null } = { left: null, right: null };

export async function startCamera(video: HTMLVideoElement) {
  updateUi({ camera: 'loading', cameraInfo: 'Loading hand tracker…' });
  try {
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
    video.srcObject = stream;
    await video.play();
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    landmarker = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL, delegate: store.get().prefs.gpu ? 'GPU' : 'CPU' },
      runningMode: 'VIDEO',
      numHands: 2,
    });
    updateUi({ camera: 'on', cameraInfo: '' });
    loop(video);
  } catch (err) {
    console.error(err);
    stopCamera();
    updateUi({ camera: 'error', cameraInfo: String((err as Error)?.message ?? err) });
  }
}

export function stopCamera() {
  cancelAnimationFrame(raf);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  landmarker?.close();
  landmarker = null;
  lastHands = { left: null, right: null };
  updateUi({ camera: 'off', liveSelected: null });
}

function loop(video: HTMLVideoElement) {
  const selector = new Selector();
  const intensity = new Intensity();
  let lastT = -1, frames = 0, fpsT = performance.now();
  const step = () => {
    if (!landmarker) return;
    const now = performance.now();
    if (video.currentTime !== lastT && video.readyState >= 2) {
      lastT = video.currentTime;
      const res = landmarker.detectForVideo(video, now);
      frames++;
      let left: NormalizedLandmark[] | null = null, right: NormalizedLandmark[] | null = null;
      const swap = store.get().prefs.swapHands;
      res.landmarks.forEach((lm, i) => {
        // MediaPipe handedness assumes a mirrored image; the raw webcam frame is not mirrored.
        let isLeft = res.handedness[i]?.[0]?.categoryName === 'Right';
        if (swap) isLeft = !isLeft;
        if (isLeft) left = lm; else right = lm;
      });
      lastHands = { left, right };
      const { prefs, ui } = store.get();
      let sel: LiveParam | null;
      if (prefs.oneHandMode) sel = ui.liveSelected; // picked with keys / clicks
      else {
        sel = selector.update(left ? fingerCount(left) : 0, now);
        if (sel !== ui.liveSelected) updateUi({ liveSelected: sel });
      }
      const v = intensity.update(right, now);
      if (v !== null && sel) setLive(sel, v);
    }
    if (now - fpsT > 1000) {
      updateUi({ cameraInfo: `${Math.round((frames * 1000) / (now - fpsT))} fps` });
      frames = 0; fpsT = now;
    }
    raf = requestAnimationFrame(step);
  };
  step();
}
