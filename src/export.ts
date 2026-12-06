// Audio export and project bundles (#9).
import { get, set } from 'idb-keyval';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { DEFAULT_SIDECHAIN, Graph } from './audio/engine';
import { projectMix } from './audio/fx';
import { songScenes } from './arrange';
import { playAudioPass } from './audioLayers';
import { DEFAULT_VOCAL_MIX } from './audio/vocalChain';
import { quantizedTime, samples } from './controller';
import { velocityGain } from './groove';
import { renderKit } from './kits';
import { migrateProject, projectKey } from './harmony';
import { isArpKit } from './arp';
import { prepareArpNotes, scheduleArpHold } from './arpPlayer';
import { sampleKey, store } from './store';
import type { Layer, Project, Scene } from './types';

const SR = 44100;

export function encodeWav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels, len = buf.length;
  const out = new DataView(new ArrayBuffer(44 + len * ch * 2));
  const w = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + len * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * ch * 2, true);
  out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, len * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) {
    const v = Math.max(-1, Math.min(1, data[c][i]));
    out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2;
  }
  return new Blob([out], { type: 'audio/wav' });
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const safe = (s: string) => s.replace(/[^\w-]+/g, '_');

/**
 * Offline render: scenes in order, each looped `repeats` times. No gestures.
 * `onlyLayer` renders a single layer (a stem).
 */
export async function renderScenes(project: Project, scenes: Scene[], repeatsArg: number | number[] = 2, onlyLayer?: string): Promise<AudioBuffer> {
  const spb = 60 / project.bpm;
  const reps = (i: number) => (Array.isArray(repeatsArg) ? repeatsArg[i] : repeatsArg);
  const total = scenes.reduce((t, sc, i) => t + sc.bars * 4 * spb * reps(i), 0) + 2.5; // tail
  const ctx = new OfflineAudioContext(2, Math.ceil(total * SR), SR);
  const graph = new Graph(ctx, project.bpm);
  graph.sidechain = project.sidechain ?? DEFAULT_SIDECHAIN;
  graph.setMix(projectMix(project), 0);
  graph.vocal.setSends(project.vocal ?? DEFAULT_VOCAL_MIX, 0);
  const bufs = new Map<string, (AudioBuffer | null)[]>();
  const key = projectKey(project);
  for (const kit of project.kits) {
    bufs.set(kit.id, await renderKit(ctx, kit, project.chops, samples, key));
    if (isArpKit(kit)) await prepareArpNotes(kit, key);
  }
  let t0 = 0;
  for (const [si, sc] of scenes.entries()) {
    const repeats = reps(si);
    const L = sc.bars * 4;
    const solo = sc.layers.some((l) => l.solo);
    const layers: Layer[] = sc.layers.filter((l) => (onlyLayer ? l.id === onlyLayer : !l.muted && (!solo || l.solo)));
    for (let r = 0; r < repeats; r++) {
      for (const l of layers) {
        const take = l.audio && samples.get(l.audio.sampleId);
        if (l.audio && take) {
          const dest = graph.vocal.layer(l.id);
          dest.gain.value = l.volume;
          playAudioPass({ ctx, buf: take, dest, layer: l.audio, cycleStart: t0 + r * L * spb, L, spb });
        }
        for (const ev of l.events) {
          const kit = project.kits.find((k) => k.id === ev.kitId);
          if (!kit) continue;
          const pad = kit.pads[ev.pad];
          const bus = graph.layerBus(l.id, ev.grid);
          bus.gain.gain.value = l.volume;
          const when = t0 + (r * L + quantizedTime(ev, l, L)) * spb;
          if (isArpKit(kit)) {
            scheduleArpHold({ graph, kit, key, pad: ev.pad, grid: ev.grid, bus, start: when, dur: ev.dur * spb, origin: t0 + r * L * spb, spb });
            continue;
          }
          graph.trigger(kit, bufs.get(kit.id)?.[ev.pad] ?? null, pad, {
            grid: ev.grid, when, bus, gainMul: velocityGain(ev),
            holdFor: pad.mode === 'hold' ? ev.dur * spb : undefined,
          });
        }
      }
    }
    t0 += L * spb * repeats;
  }
  return ctx.startRendering();
}

/** The whole track: the song arrangement if there is one, otherwise every scene twice. */
export async function exportTrackWav() {
  const p = store.get().project;
  const song = songScenes(p);
  const buf = song.scenes.length ? await renderScenes(p, song.scenes, song.repeats) : await renderScenes(p, p.scenes);
  download(encodeWav(buf), `${safe(p.name)}.wav`);
}

export async function exportSceneWav(sceneId: string) {
  const p = store.get().project;
  const sc = p.scenes.find((s) => s.id === sceneId)!;
  download(encodeWav(await renderScenes(p, [sc])), `${safe(p.name)}-${safe(sc.name)}.wav`);
}

/** Per-layer stems of one scene, zipped. */
export async function exportStems(sceneId: string) {
  const p = store.get().project;
  const sc = p.scenes.find((s) => s.id === sceneId)!;
  const files: Record<string, Uint8Array> = {};
  for (const l of sc.layers) {
    const wav = encodeWav(await renderScenes(p, [sc], 2, l.id));
    files[`${safe(l.name)}.wav`] = new Uint8Array(await wav.arrayBuffer());
  }
  download(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), `${safe(p.name)}-${safe(sc.name)}-stems.zip`);
}

// ---------- live performance recording ----------

let recorder: MediaRecorder | null = null;
export function startLiveRecording(stream: MediaStream) {
  const chunks: Blob[] = [];
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
  recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = () => download(new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' }), `${safe(store.get().project.name)}-live.webm`);
  recorder.start(1000);
}
export function stopLiveRecording() { recorder?.stop(); recorder = null; }

// ---------- .airjam bundle ----------

export async function exportBundle() {
  const p = store.get().project;
  const files: Record<string, Uint8Array> = { 'project.json': strToU8(JSON.stringify(p, null, 1)) };
  for (const s of p.samples) {
    const data = await get<ArrayBuffer>(sampleKey(s.id));
    if (data) files[`samples/${s.id}`] = new Uint8Array(data);
  }
  download(new Blob([zipSync(files, { level: 1 })], { type: 'application/zip' }), `${safe(p.name)}.airjam`);
}

export async function readBundle(file: File): Promise<Project> {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  if (!files['project.json']) throw new Error('Not an .airjam bundle (no project.json)');
  const project = JSON.parse(strFromU8(files['project.json'])) as Project;
  if (project.version !== 1 || !Array.isArray(project.scenes)) throw new Error('Unsupported project version');
  for (const s of project.samples) {
    const bytes = files[`samples/${s.id}`];
    if (bytes) await set(sampleKey(s.id), bytes.slice().buffer);
  }
  return migrateProject(project);
}
