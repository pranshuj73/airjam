// Vocals: the mic session, learning the room tone, and turning takes into samples.
// UI lives in ui/Vocals.tsx; the audio plumbing in audio/mic.ts; pure maths in vocalMath.ts.
import { useSyncExternalStore } from 'react';
import { del, set } from 'idb-keyval';
import { silencedAudioLayers } from './audioLayers';
import { getEngine, loopBeatAt, loopBeats, nextTimeAtBeat, play, samples, secondsPerBeat, startAudio } from './controller';
import { encodeWav } from './export';
import { uid } from './kits';
import { Mic, micErrorMessage } from './audio/mic';
import { currentScene, sampleKey, store, toast, updatePrefs, updateProject, updateScene } from './store';
import { openChopEditor } from './ui/ChopEditor';
import type { AudioLayer, Layer, VocalPrefs } from './types';
import { DEFAULT_GATE_DB, dropTake, extractFrames, GATE_MARGIN_DB, gateTake, joinChunks, roomToneDb, takeLag, takeName, trimRange } from './vocalMath';
import type { Capture } from './audio/mic';

export const DEFAULT_VOCAL_PREFS: VocalPrefs = { clean: 'light', monitor: false };
export const vocalPrefs = (): VocalPrefs => ({ ...DEFAULT_VOCAL_PREFS, ...store.get().prefs.vocal });
export const setVocalPrefs = (patch: Partial<VocalPrefs>) => updatePrefs({ vocal: { ...vocalPrefs(), ...patch } });

// ---------- session state (transient, not saved) ----------

export type MicStatus = 'closed' | 'opening' | 'open' | 'error';
export interface VocalState {
  status: MicStatus;
  /** error text, or a note about how cleaning ended up */
  message: string | null;
  /** what is recording right now */
  busy: null | 'sample' | 'learning' | 'layer';
  /** the audio layer being recorded: counting in until `punchAt` (ctx time), then one take per pass */
  layerRec: null | { layerId: string; punchAt: number; recording: boolean; pass: number };
}

let state: VocalState = { status: 'closed', message: null, busy: null, layerRec: null };
const subs = new Set<() => void>();
function setState(patch: Partial<VocalState>) {
  state = { ...state, ...patch };
  for (const f of subs) f();
}
export const vocalState = () => state;
export function useVocalState(): VocalState {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
}

let mic: Mic | null = null;
export const currentMic = () => mic;

/** Open (or reopen, after a device or cleaning change) the mic with the current prefs. */
export async function openMic(): Promise<Mic | null> {
  await startAudio();
  const p = vocalPrefs();
  mic?.close();
  mic = null;
  setState({ status: 'opening', message: null });
  try {
    const e = getEngine();
    mic = await Mic.open(e.ctx, { deviceId: p.deviceId, clean: p.clean, monitorDest: e.graph.vocal.input });
    mic.setMonitor(p.monitor);
    setState({ status: 'open', message: mic.note });
    return mic;
  } catch (err) {
    setState({ status: 'error', message: micErrorMessage(err) });
    return null;
  }
}

export function closeMic() {
  if (layerRec) void stopLayerTake();
  mic?.close();
  mic = null;
  setState({ status: 'closed', message: null, busy: null, layerRec: null });
}

/** Change device or cleaning: saved, and the open mic is reopened with it. */
export async function changeInput(patch: Pick<Partial<VocalPrefs>, 'deviceId' | 'clean'>) {
  setVocalPrefs(patch);
  if (mic && !state.busy) await openMic();
}

export function setMonitor(on: boolean) {
  setVocalPrefs({ monitor: on });
  mic?.setMonitor(on);
}

const ensureMic = async () => mic ?? (await openMic());

/** Gate threshold for post-cleaning: above the learned room tone, or a safe default. */
export function gateThreshold(): number {
  const f = vocalPrefs().floorDb;
  return f !== undefined ? f + GATE_MARGIN_DB : DEFAULT_GATE_DB;
}

/** Turn a captured take down between phrases (strong cleaning only). */
export function postClean(data: Float32Array, sampleRate: number): Float32Array {
  return vocalPrefs().clean === 'strong' ? gateTake(data, sampleRate, gateThreshold()) : data;
}

/** Store mono PCM as a sample (like an import). Returns its id. */
export async function saveTake(data: Float32Array, name: string): Promise<string> {
  const ctx = getEngine().ctx;
  const buf = ctx.createBuffer(1, Math.max(1, data.length), ctx.sampleRate);
  buf.copyToChannel(data, 0);
  const bytes = await encodeWav(buf).arrayBuffer();
  const id = uid();
  await set(sampleKey(id), bytes);
  samples.set(id, buf);
  updateProject((x) => ({ ...x, samples: [...x.samples, { id, name, duration: buf.duration, mime: 'audio/wav' }] }));
  return id;
}

// ---------- room tone ----------

/** Record 2 s of the room (stay quiet) and learn its level for the gate. */
export async function learnRoomTone() {
  const m = await ensureMic();
  if (!m || state.busy) return;
  setState({ busy: 'learning' });
  try {
    const cap = await m.capture();
    await new Promise((r) => setTimeout(r, 2000));
    const { data } = joinChunks(await cap.stop());
    const floor = roomToneDb(data, m.ctx.sampleRate);
    if (!Number.isFinite(floor)) { toast('Heard nothing from the mic: is it muted?'); return; }
    setVocalPrefs({ floorDb: Math.round(floor * 10) / 10 });
    toast(`Room tone learned: ${floor.toFixed(0)} dB`);
  } finally {
    setState({ busy: null });
  }
}

// ---------- free takes → samples (for chopping) ----------

let sampleCapture: Capture | null = null;

/** Start a free take, or finish it: cleaned, trimmed, saved as a sample, opened in the chop editor. */
export async function toggleSampleTake() {
  if (sampleCapture) return finishSampleTake();
  if (state.busy) return;
  const m = await ensureMic();
  if (!m) return;
  sampleCapture = await m.capture();
  setState({ busy: 'sample' });
}

async function finishSampleTake() {
  const cap = sampleCapture!;
  sampleCapture = null;
  const m = mic!;
  const sr = m.ctx.sampleRate;
  try {
    const { data } = joinChunks(await cap.stop());
    const cleaned = postClean(data, sr);
    const keep = trimRange(cleaned, sr, Math.max(gateThreshold(), -60));
    if (!keep) { toast('That take was silent: check the input level'); return; }
    const n = store.get().project.samples.filter((x) => x.name.startsWith('Vocal take ')).length + 1;
    const id = await saveTake(cleaned.slice(keep[0], keep[1]), `Vocal take ${n}.wav`);
    openChopEditor(id);
  } finally {
    setState({ busy: null });
  }
}

// ---------- audio layers (ADR 0014) ----------

interface LayerRec {
  layerId: string;
  sceneId: string;
  cap: Capture;
  /** ctx time of the first loop pass's start (the punch-in) */
  punchAt: number;
  /** seconds from a beat being scheduled to the singer's note on it reaching the capture */
  lag: number;
  loopSec: number;
  bpm: number;
  pass: number;
  timer?: ReturnType<typeof setTimeout>;
  unsub: () => void;
}
let layerRec: LayerRec | null = null;

const sceneLayer = (id: string): Layer | undefined => currentScene().layers.find((l) => l.id === id);
const patchAudio = (sceneId: string, layerId: string, fn: (a: AudioLayer) => AudioLayer) =>
  updateScene(sceneId, (sc) => ({ ...sc, layers: sc.layers.map((l) => (l.id === layerId && l.audio ? { ...l, audio: fn(l.audio) } : l)) }));

/**
 * Record vocal takes into an audio layer: a new one, or more takes on `layerId`. Starts the
 * transport if needed (the first bar is the count-in), punches in on the next bar line (or, for
 * an existing layer, the next time the loop reaches where its takes start) and keeps one take
 * per loop pass until you stop. The newest complete take plays.
 */
export async function recordLayerTake(layerId?: string) {
  if (layerRec || state.busy) return;
  const m = await ensureMic();
  if (!m) return;
  if (!store.get().ui.playing) await play();
  const sc = currentScene();
  const spb = secondsPerBeat();
  const L = loopBeats(sc);
  const now = m.ctx.currentTime;
  let layer = layerId ? sceneLayer(layerId) : undefined;
  let punchAt: number;
  if (layer?.audio) {
    punchAt = nextTimeAtBeat(layer.audio.startBeat, now + 0.15);
  } else {
    // the next bar line far enough ahead to start capturing before it
    const pos = loopBeatAt(now + 0.15);
    const nextBar = ((Math.floor(pos / 4 + 1e-6) + 1) * 4) % L;
    punchAt = nextTimeAtBeat(nextBar, now + 0.15);
    const n = sc.layers.filter((l) => l.audio).length + 1;
    const fresh: Layer = {
      id: uid(), name: `Vocal ${n}`, events: [], muted: false, solo: false, volume: 1, quantize: null,
      audio: { sampleId: '', startBeat: nextBar, takes: [] },
    };
    layer = fresh;
    updateScene(sc.id, (x) => ({ ...x, layers: [...x.layers, fresh], redo: [] }));
  }
  const id = layer.id;
  const cap = await m.capture();
  const p = store.get();
  const lag = takeLag({
    outputLatency: getEngine().latencyMs() / 1000,
    calibrated: p.prefs.inputOffsetMs !== undefined ? p.prefs.inputOffsetMs / 1000 : undefined,
    mic: m.latency,
  });
  silencedAudioLayers.add(id);
  const rec: LayerRec = { layerId: id, sceneId: sc.id, cap, punchAt, lag, loopSec: L * spb, bpm: p.project.bpm, pass: 0, unsub: () => {} };
  // anything that moves the loop under the take (stop, tempo, another scene) ends recording
  rec.unsub = store.subscribe(() => {
    const x = store.get();
    if (!x.ui.playing || x.ui.sceneId !== rec.sceneId || x.project.bpm !== rec.bpm) void stopLayerTake();
  });
  layerRec = rec;
  setState({ busy: 'layer', layerRec: { layerId: id, punchAt, recording: false, pass: 0 } });
  schedulePass(rec);
  // flip the status from counting in to recording at the punch
  setTimeout(() => {
    if (layerRec === rec) setState({ layerRec: { layerId: id, punchAt, recording: true, pass: 0 } });
  }, Math.max(0, (punchAt - m.ctx.currentTime) * 1000));
}

/** Save pass `rec.pass` once its last sample (plus lag and a flush margin) has been captured. */
function schedulePass(rec: LayerRec) {
  const ctx = getEngine().ctx;
  const end = rec.punchAt + (rec.pass + 1) * rec.loopSec + rec.lag + 0.15;
  rec.timer = setTimeout(() => {
    if (layerRec !== rec) return;
    void savePass(rec, rec.pass);
    rec.pass++;
    setState({ layerRec: { layerId: rec.layerId, punchAt: rec.punchAt, recording: true, pass: rec.pass } });
    schedulePass(rec);
  }, Math.max(0, (end - ctx.currentTime) * 1000));
}

async function savePass(rec: LayerRec, pass: number) {
  const sr = getEngine().ctx.sampleRate;
  const start = Math.round((rec.punchAt + pass * rec.loopSec + rec.lag) * sr);
  const len = Math.round(rec.loopSec * sr);
  const data = postClean(extractFrames(rec.cap.chunks, start, len), sr);
  // drop captured audio no pass needs any more (the next pass starts at start + len)
  const keepFrom = start + len - sr;
  const old = rec.cap.chunks.findIndex((c) => c.frame + c.data.length >= keepFrom);
  if (old > 0) rec.cap.chunks.splice(0, old);
  const layer = store.get().project.scenes.find((s) => s.id === rec.sceneId)?.layers.find((l) => l.id === rec.layerId);
  if (!layer?.audio) return;
  const sampleId = await saveTake(data, `${takeName(layer.name, layer.audio.takes.length)}.wav`);
  patchAudio(rec.sceneId, rec.layerId, (a) => ({ ...a, sampleId, takes: [...a.takes, sampleId] }));
  toast(`${layer.name}: take ${layer.audio.takes.length + 1} saved`);
}

/** Stop recording takes. A loop pass that hasn't finished is thrown away. */
export async function stopLayerTake() {
  const rec = layerRec;
  if (!rec) return;
  layerRec = null;
  clearTimeout(rec.timer);
  rec.unsub();
  silencedAudioLayers.delete(rec.layerId);
  setState({ busy: null, layerRec: null });
  await rec.cap.stop();
  // a new layer that never got a complete take goes away again
  const layer = store.get().project.scenes.find((s) => s.id === rec.sceneId)?.layers.find((l) => l.id === rec.layerId);
  if (layer?.audio && !layer.audio.takes.length) {
    updateScene(rec.sceneId, (sc) => ({ ...sc, layers: sc.layers.filter((l) => l.id !== rec.layerId) }));
    toast('No complete loop was recorded, so no take was kept');
  }
}

/** Pick which take plays. */
export function selectTake(layerId: string, sampleId: string) {
  patchAudio(currentScene().id, layerId, (a) => (a.takes.includes(sampleId) ? { ...a, sampleId } : a));
}

/** Delete a take and its sample. The neighbouring take plays instead. */
export async function deleteTake(layerId: string, sampleId: string) {
  const sc = currentScene();
  const a = sc.layers.find((l) => l.id === layerId)?.audio;
  if (!a) return;
  const next = dropTake(a.takes, a.sampleId, sampleId);
  patchAudio(sc.id, layerId, (x) => ({ ...x, takes: next.takes, sampleId: next.selected ?? '' }));
  updateProject((p) => ({ ...p, samples: p.samples.filter((x) => x.id !== sampleId) }));
  samples.delete(sampleId);
  await del(sampleKey(sampleId));
}

/** Open a take in the chop editor. */
export const chopTake = (sampleId: string) => openChopEditor(sampleId);
