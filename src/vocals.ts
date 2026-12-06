// Vocals: the mic session, learning the room tone, and turning takes into samples.
// UI lives in ui/Vocals.tsx; the audio plumbing in audio/mic.ts; pure maths in vocalMath.ts.
import { useSyncExternalStore } from 'react';
import { set } from 'idb-keyval';
import { getEngine, samples, startAudio } from './controller';
import { encodeWav } from './export';
import { uid } from './kits';
import { Mic, micErrorMessage } from './audio/mic';
import { sampleKey, store, toast, updatePrefs, updateProject } from './store';
import { openChopEditor } from './ui/ChopEditor';
import type { VocalPrefs } from './types';
import { DEFAULT_GATE_DB, GATE_MARGIN_DB, gateTake, joinChunks, roomToneDb, trimRange } from './vocalMath';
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
}

let state: VocalState = { status: 'closed', message: null, busy: null };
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
  mic?.close();
  mic = null;
  setState({ status: 'closed', message: null, busy: null });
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
