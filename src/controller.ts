// The app controller: pads, transport/looper, scenes and live parameters.
// UI components call these functions; state lives in store.ts.
import { get } from 'idb-keyval';
import { DEFAULT_SIDECHAIN, Engine, type Bus, type Voice } from './audio/engine';
import { renderClicks } from './audio/synth';
import { ACCENT_VEL, DEFAULT_VEL, inferLoop, liveGain, swung, tapBpm, velocityGain } from './groove';
import { kitSignature, renderKit, uid } from './kits';
import { hintPads, projectKey } from './harmony';
import { DEFAULT_ARP, isArpKit } from './arp';
import { playAudioPass, silencedAudioLayers, stopAudioLayers, trackLive } from './audioLayers';
import { prepareArpNotes, scheduleArpHold, startLiveArp, stopLiveArp } from './arpPlayer';
import { currentScene, type LitSource, sampleKey, store, toast, updateProject, updateScene, updateUi } from './store';
import { LIVE_PARAMS } from './types';
import { cursorLayer } from './timelineEdit';
import type { FocusTarget, GridIndex, Kit, Layer, LiveParam, PadEvent, Project, Scene } from './types';

let engine: Engine | null = null;
export const samples = new Map<string, AudioBuffer>();
const signatures = new Map<string, string>();
let clicks: AudioBuffer[] = [];

export function getEngine(): Engine {
  if (!engine) {
    engine = new Engine(store.get().project.bpm);
    engine.graph.sidechain = store.get().project.sidechain ?? DEFAULT_SIDECHAIN;
    renderClicks().then((c) => (clicks = c));
    applyAllLive();
  }
  return engine;
}

export async function startAudio() {
  const e = getEngine();
  await e.resume();
  await loadSamples();
  await ensureBuffers();
}

// ---------- buffers ----------

export async function loadSamples() {
  const e = getEngine();
  for (const meta of store.get().project.samples) {
    if (samples.has(meta.id)) continue;
    const data = await get<ArrayBuffer>(sampleKey(meta.id));
    if (data) {
      try { samples.set(meta.id, await e.ctx.decodeAudioData(data.slice(0))); } catch { toast(`Could not decode ${meta.name}`); }
    }
  }
}

let rendering: Promise<void> = Promise.resolve();
/** Render any kit whose content changed. Serialized so renders never race. */
export function ensureBuffers(): Promise<void> {
  rendering = rendering.then(async () => {
    const e = getEngine();
    const { project } = store.get();
    const key = projectKey(project);
    await Promise.all(project.kits.map(async (kit) => {
      if (isArpKit(kit)) await prepareArpNotes(kit, key);
      const sig = kitSignature(kit, project.chops, key) + ':' + project.samples.length;
      if (signatures.get(kit.id) === sig && e.buffers.has(kit.id)) return;
      signatures.set(kit.id, sig);
      e.buffers.set(kit.id, await renderKit(e.ctx, kit, project.chops, samples, key));
    }));
  }).catch((err) => { console.error(err); toast('Sound rendering failed'); });
  return rendering;
}

// Re-render when kits, chops or the project key change.
let lastKits: Project['kits'] | null = null, lastChops: Project['chops'] | null = null, lastKey: Project['key'] | null = null;
store.subscribe(() => {
  const s = store.get();
  if (!engine || (s.project.kits === lastKits && s.project.chops === lastChops && s.project.key === lastKey)) return;
  lastKits = s.project.kits; lastChops = s.project.chops; lastKey = s.project.key;
  ensureBuffers();
});

// ---------- pads ----------

const kitOnGrid = (p: Project, g: GridIndex): Kit => p.kits.find((k) => k.id === p.gridKits[g]) ?? p.kits[0];

interface Held { voice: ReturnType<Engine['graph']['trigger']>; event?: PadEvent; startBeat: number; free?: FreeHit }
const held = new Map<string, Held>();

/** Light (source) or unlight (null) pads, in one store update. */
function setLit(changes: [key: string, by: LitSource | null][]) {
  if (!changes.length) return;
  updateUi((u) => {
    const keys = new Set(changes.map(([k]) => k));
    const litBy = { ...u.litBy };
    const litPads = u.litPads.filter((k) => !keys.has(k));
    for (const [k, by] of changes) if (by !== null) { litPads.push(k); litBy[k] = by; }
    return { litPads, litBy };
  });
}

const flash = (grid: GridIndex, pad: number, on: boolean) => setLit([[`${grid}:${pad}`, on ? 'live' : null]]);

// Playback lighting: scheduled windows in ctx time, applied by one rAF loop that writes the store only on change.
interface PlaybackFlash { key: string; grid: GridIndex; kitId: string; by: LitSource; start: number; end: number }
let flashes: PlaybackFlash[] = [];
const playbackLit = new Set<string>();
let flashRaf = 0;

/** Light a pad while a recorded layer plays it (only if that kit is on the grid). */
function playbackFlash(ev: PadEvent, by: LitSource, start: number, end: number) {
  flashes.push({ key: `${ev.grid}:${ev.pad}`, grid: ev.grid, kitId: ev.kitId, by, start, end });
  if (!flashRaf) flashRaf = requestAnimationFrame(flashFrame);
}

function flashFrame() {
  const s = store.get();
  const now = getEngine().ctx.currentTime;
  flashes = flashes.filter((f) => f.end > now);
  const on = new Map<string, LitSource>();
  if (s.ui.playing) for (const f of flashes) if (f.start <= now && s.project.gridKits[f.grid] === f.kitId) on.set(f.key, f.by);
  const changes: [string, LitSource | null][] = [];
  for (const k of playbackLit) if (!on.has(k)) { playbackLit.delete(k); if (!held.has(k)) changes.push([k, null]); }
  for (const [k, by] of on) if (!playbackLit.has(k)) { playbackLit.add(k); changes.push([k, by]); }
  setLit(changes);
  flashRaf = flashes.length || playbackLit.size ? requestAnimationFrame(flashFrame) : 0;
}

/** `accent`: Shift was held, so the hit plays and records louder. */
export function padDown(grid: GridIndex, pad: number, accent = false) {
  const e = getEngine();
  if (e.ctx.state !== 'running') void startAudio();
  const s = store.get();
  const kit = kitOnGrid(s.project, grid);
  const key = `${grid}:${pad}`;
  if (held.has(key)) return;
  // an arp kit already repeats on the grid: note repeat leaves it to the arpeggiator
  if (repeatHeld && !isArpKit(kit)) {
    // note repeat: the repeat scheduler plays (and records) this pad until it is released
    held.set(key, { voice: null, startBeat: 0 });
    flash(grid, pad, true);
    updateUi({ selectedPad: { grid, pad }, activeGrid: grid });
    startRepeat(grid, pad, accent);
    return;
  }
  const settings = kit.pads[pad];
  // an arp kit's chord pad arpeggiates while held instead of striking the chord
  const voice = isArpKit(kit) ? null : e.graph.trigger(kit, e.buffers.get(kit.id)?.[pad] ?? null, settings, { grid, gainMul: liveGain(accent) });
  if (isArpKit(kit)) {
    const pressedAt = e.ctx.currentTime;
    startLiveArp(key, {
      graph: e.graph, kit, key: projectKey(s.project), pad, grid,
      clock: () => ({ origin: store.get().ui.playing ? startAt : pressedAt, spb: spb() }),
    });
  }
  flash(grid, pad, true);
  const hints = kit.kind === 'melodic' && kit.mode === 'chord' ? { grid, kitId: kit.id, pads: hintPads(pad) } : undefined;
  updateUi({ selectedPad: { grid, pad }, activeGrid: grid, ...(hints && { hints }) });
  if (s.ui.recording === 'free') { held.set(key, { voice, startBeat: 0, free: recordFreeHit(grid, kit.id, pad, accent) }); return; }
  let event: PadEvent | undefined;
  const beat = heardBeats();
  const recId = s.ui.recordingLayerId;
  if (recId && isRecordingNow()) {
    event = { grid, kitId: kit.id, pad, time: beat, dur: 0.25, vel: accent ? ACCENT_VEL : DEFAULT_VEL };
    justPlayed.push({ ev: event, until: e.ctx.currentTime + loopBeats() * spb() / 2 });
    addRecorded(recId, event, kit);
  }
  held.set(key, { voice, event, startBeat: beat });
}

export function padUp(grid: GridIndex, pad: number) {
  const key = `${grid}:${pad}`;
  endRepeat(key);
  const h = held.get(key);
  held.delete(key);
  stopLiveArp(key);
  flash(grid, pad, false);
  if (!h) return;
  if (h.free) h.free.end = getEngine().ctx.currentTime;
  const kit = kitOnGrid(store.get().project, grid);
  if (h.voice && kit.pads[pad].mode === 'hold') getEngine().graph.stopVoice(h.voice);
  // the hit may have outlived the take (recording stops after one pass), so update it wherever it is
  if (h.event) {
    const loop = loopBeats();
    const dur = Math.max(0.0625, ((heardBeats() - h.startBeat) % loop + loop) % loop);
    const ev = h.event;
    updateScene(store.get().ui.sceneId, (sc) => ({
      ...sc,
      layers: sc.layers.map((l) => (l.events.includes(ev) ? { ...l, events: l.events.map((x) => (x === ev ? { ...x, dur } : x)) } : l)),
    }));
  }
}

// ---------- note repeat ----------
// Hold H and a pad: the pad retriggers at the repeat rate, on the transport's grid.

let repeatHeld = false;
interface Repeater {
  grid: GridIndex; pad: number; accent: boolean; next: number;
  /** repeats queued in the look-ahead window: cancelled (and un-recorded) on release */
  queued: { t: number; voice: Voice | null; ev?: PadEvent; layerId?: string }[];
}
const repeaters = new Map<string, Repeater>();
let repeatTimer: ReturnType<typeof setInterval> | undefined;

/** Steps per beat: 2 = 1/8, 4 = 1/16, 3 = 1/8 triplets. */
export const repeatRate = () => store.get().prefs.repeatRate ?? 4;
const repeatStep = () => spb() / repeatRate();

export function setRepeatHeld(on: boolean) {
  repeatHeld = on;
  if (!on) for (const k of [...repeaters.keys()]) endRepeat(k);
}

/** Stop a pad's repeats, dropping any queued past the moment of release. */
function endRepeat(key: string) {
  const r = repeaters.get(key);
  if (!r) return;
  repeaters.delete(key);
  const e = getEngine();
  const now = e.ctx.currentTime;
  const late = r.queued.filter((q) => q.t > now);
  for (const q of late) e.graph.cancelPending(q.voice);
  const drop = new Set(late.map((q) => q.ev).filter(Boolean));
  if (!drop.size) return;
  updateScene(store.get().ui.sceneId, (sc) => ({
    ...sc, layers: sc.layers.map((l) => (late.some((q) => q.layerId === l.id) ? { ...l, events: l.events.filter((x) => !drop.has(x)) } : l)),
  }));
}

function startRepeat(grid: GridIndex, pad: number, accent: boolean) {
  const e = getEngine();
  const now = e.ctx.currentTime;
  const step = repeatStep();
  const r: Repeater = { grid, pad, accent, next: now, queued: [] };
  if (store.get().ui.playing) {
    // Steps sit on the click grid (startAt + n * step). Pressed just after a step, as heard?
    // Play it now and count it as that step; otherwise start on the next step.
    const heard = (now - inputLatency() - startAt) / step;
    if (heard - Math.floor(heard) < 0.25) fireRepeat(r, now, beatsAt(startAt + Math.floor(heard) * step));
    r.next = startAt + Math.ceil((now + 0.005 - startAt) / step) * step;
  }
  repeaters.set(`${grid}:${pad}`, r);
  if (!repeatTimer) repeatTimer = setInterval(repeatTick, 25);
  repeatTick();
}

function repeatTick() {
  if (!repeaters.size) { clearInterval(repeatTimer); repeatTimer = undefined; return; }
  const horizon = getEngine().ctx.currentTime + LOOKAHEAD;
  for (const r of repeaters.values()) {
    r.queued = r.queued.filter((q) => q.t > horizon - LOOKAHEAD);
    while (r.next < horizon) { fireRepeat(r, r.next); r.next += repeatStep(); }
  }
}

/** Play one repeat at ctx time `t`, recording it (at `beat`, default the loop position of `t`) if a layer is recording. */
function fireRepeat(r: Repeater, t: number, beat?: number) {
  const e = getEngine();
  const s = store.get();
  const kit = kitOnGrid(s.project, r.grid);
  const settings = kit.pads[r.pad];
  const step = repeatStep();
  const voice = e.graph.trigger(kit, e.buffers.get(kit.id)?.[r.pad] ?? null, settings, {
    grid: r.grid, when: t, gainMul: liveGain(r.accent), holdFor: settings.mode === 'hold' ? step * 0.5 : undefined,
  });
  const queued: Repeater['queued'][number] = { t, voice };
  r.queued.push(queued);
  const recId = s.ui.recordingLayerId;
  if (!recId || !s.ui.playing || s.ui.recording === 'off' || (s.ui.recording === 'countin' && t < punchAt - 0.01)) return;
  const ev: PadEvent = {
    grid: r.grid, kitId: kit.id, pad: r.pad, time: beat ?? beatsAt(t), dur: Math.min(0.25, 0.5 / repeatRate()),
    vel: r.accent ? ACCENT_VEL : DEFAULT_VEL,
  };
  justPlayed.push({ ev, until: t + loopBeats() * spb() / 2 });
  queued.ev = ev; queued.layerId = recId;
  addRecorded(recId, ev, kit);
}

/** Append a recorded hit; a layer's first hit sets its snap grid to that kit's default. */
function addRecorded(layerId: string, ev: PadEvent, kit: Kit) {
  updateScene(store.get().ui.sceneId, (sc) => ({
    ...sc,
    layers: sc.layers.map((l) => (l.id !== layerId ? l
      : { ...l, events: [...l.events, ev], ...(l.events.length === 0 && { quantize: kit.quantize === undefined ? 16 : kit.quantize }) })),
  }));
}

// ---------- banks & grids ----------

/** Turn the arpeggiator on or off for the kit on a grid (melodic kits only). */
export function toggleArp(grid: GridIndex = store.get().ui.activeGrid) {
  const p = store.get().project;
  const kit = kitOnGrid(p, grid);
  if (kit.kind !== 'melodic') return toast('The arpeggiator works on melodic kits');
  const on = !kit.arp?.on;
  updateProject((x) => ({ ...x, kits: x.kits.map((k) => (k.id === kit.id && k.kind === 'melodic' ? { ...k, arp: { ...DEFAULT_ARP, ...k.arp, on } } : k)) }));
  toast(on ? `Arp on: ${kit.name}${kit.mode === 'chord' ? '' : ' (switch it to chord mode to hear it)'}` : `Arp off: ${kit.name}`);
}

export function switchGrid() { updateUi((u) => ({ activeGrid: (1 - u.activeGrid) as GridIndex })); }

export function cycleBank(dir: 1 | -1, grid: GridIndex = store.get().ui.activeGrid) {
  updateProject((p) => {
    const i = p.kits.findIndex((k) => k.id === p.gridKits[grid]);
    const next = p.kits[(i + dir + p.kits.length) % p.kits.length];
    const gridKits = [...p.gridKits] as [string, string];
    gridKits[grid] = next.id;
    return { ...p, gridKits };
  });
}

// ---------- transport / looper (#6) ----------

let startAt = 0; // ctx time of beat 0 of the current loop cycle
let punchAt = 0; // ctx time recording starts (end of the count-in, or the next bar when already playing)
let scheduledUntil = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const LOOKAHEAD = 0.12;
/** Called as each new loop cycle is scheduled, with its start (ctx time), after any queued scene launched. */
export const loopListeners = new Set<(cycleStart: number) => void>();

const spb = () => 60 / store.get().project.bpm;
export const loopBeats = (sc: Scene = currentScene()) => sc.bars * 4;

export function positionBeats(): number {
  if (!store.get().ui.playing || !engine) return 0;
  return beatsAt(engine.ctx.currentTime);
}

/** Seconds per beat at the current tempo. */
export const secondsPerBeat = () => spb();

/**
 * The first ctx time at or after `after` when the loop is at `beat` (transport playing).
 * Starts from well before `startAt`, which can run one cycle ahead of the clock.
 */
export function nextTimeAtBeat(beat: number, after: number): number {
  const loop = loopBeats() * spb();
  let t = startAt + beat * spb() - 2 * loop;
  while (t < after - 1e-9) t += loop;
  return t;
}

/** The loop position (beats) at ctx time `t`. */
export const loopBeatAt = (t: number) => beatsAt(t);

function beatsAt(t: number): number {
  const b = (t - startAt) / spb();
  const L = loopBeats();
  return ((b % L) + L) % L;
}

/**
 * Loop position of what the player is hearing right now. Sound scheduled at ctx time t
 * reaches the speakers about `outputLatency` later, so a hit played in time with the clicks
 * arrives that much late on the ctx clock. Record hits at the heard position instead.
 */
function heardBeats(): number {
  if (!store.get().ui.playing || !engine) return 0;
  return beatsAt(engine.ctx.currentTime - inputLatency());
}

/**
 * Seconds between a sound being scheduled and the player's key press landing on it: the
 * calibrated value when there is one, otherwise the browser's output latency estimate.
 */
function inputLatency(): number {
  const cal = store.get().prefs.inputOffsetMs;
  if (cal !== undefined) return cal / 1000;
  return engine ? engine.latencyMs() / 1000 : 0;
}

const pendingClicks = new Set<{ src: AudioBufferSourceNode; at: number }>();

/** Schedule one metronome click; stop() cancels clicks that haven't sounded yet. */
function scheduleClick(buf: AudioBuffer, at: number) {
  const e = getEngine();
  const src = e.ctx.createBufferSource();
  src.buffer = buf;
  src.connect(e.graph.out);
  src.start(at);
  const c = { src, at };
  pendingClicks.add(c);
  src.onended = () => pendingClicks.delete(c);
}

/** Calibration: play `n` clicks `gap` seconds apart (stopping the transport) and return their ctx times. */
export async function playCalibrationClicks(n: number, gap: number): Promise<number[]> {
  if (store.get().ui.playing) stop();
  await startAudio();
  const e = getEngine();
  const t0 = e.ctx.currentTime + 0.4;
  const times = Array.from({ length: n }, (_, i) => t0 + i * gap);
  times.forEach((t, i) => {
    scheduleClick(clicks[i % 4 === 0 ? 0 : 1], t);
  });
  return times;
}

export const audioNow = () => getEngine().ctx.currentTime;

/** A hit this close before the first downbeat counts as on it (players often rush beat 1). */
const COUNT_IN_GRACE_BEATS = 0.5;

/** Recording, or close enough to the end of the count-in that a hit belongs to the layer. */
function isRecordingNow(): boolean {
  const s = store.get();
  if (s.ui.recording === 'on') return true;
  if (s.ui.recording !== 'countin' || !engine) return false;
  return engine.ctx.currentTime - inputLatency() >= punchAt - COUNT_IN_GRACE_BEATS * spb();
}

/**
 * Hits just recorded into the live layer. You already heard them when you played them, so
 * playback skips them until the loop comes round again (no flam when a slightly early hit
 * snaps forward onto a grid line the scheduler hasn't reached yet).
 */
let justPlayed: { ev: PadEvent; until: number }[] = [];
const isJustPlayed = (ev: PadEvent, now: number) =>
  justPlayed.some((j) => j.until > now && j.ev.grid === ev.grid && j.ev.pad === ev.pad && j.ev.kitId === ev.kitId && j.ev.time === ev.time);

function audibleLayers(sc: Scene): Layer[] {
  const solo = sc.layers.some((l) => l.solo);
  return sc.layers.filter((l) => !l.muted && (!solo || l.solo));
}

/** Where a recorded hit plays in the loop (beats): snapped to the layer's grid, then swung. */
export function quantizedTime(ev: PadEvent, l: Pick<Layer, 'quantize' | 'swing'>, loop: number) {
  if (!l.quantize) return ev.time;
  const step = 4 / l.quantize;
  const q = (Math.round(ev.time / step) * step) % loop;
  return swung(q, l.quantize, l.swing ?? 0) % loop;
}

function tick() {
  const e = getEngine();
  const s = store.get();
  const now = e.ctx.currentTime;
  const end = now + LOOKAHEAD;
  let sc = currentScene(s);
  const beatDur = spb();

  // Count-in finished?
  if (s.ui.recording === 'countin' && now >= punchAt) updateUi({ recording: 'on' });
  // one pass per take: stop once the loop (as heard) comes back round, so a layer never overdubs itself
  if (s.ui.recording === 'on' && s.ui.recordingLayerId && !overdubbing && now - inputLatency() >= punchAt + loopBeats(currentScene(s)) * beatDur) {
    stopRecording();
    toast('Take recorded: press record again for another layer');
  }
  if (justPlayed.length) justPlayed = justPlayed.filter((j) => j.until > now);

  while (scheduledUntil < end) {
    const L = loopBeats(sc);
    const cycleEnd = startAt + L * beatDur;
    const from = scheduledUntil, to = Math.min(end, cycleEnd);

    // metronome
    if (s.project.metronome && clicks.length) {
      const first = Math.ceil((from - startAt) / beatDur - 1e-9);
      for (let b = first; startAt + b * beatDur < to; b++) {
        const t = startAt + b * beatDur;
        scheduleClick(clicks[((b % 4) + 4) % 4 === 0 ? 0 : 1], t);
      }
    }

    // layer events
    if (from >= startAt) {
      const layerIndex = new Map(sc.layers.map((x, i) => [x.id, i]));
      for (const raw of audibleLayers(sc)) {
        const l = raw;
        for (const ev of l.events) {
          const t = startAt + quantizedTime(ev, l, L) * beatDur;
          if (t < from || t >= to) continue;
          if (raw.id === s.ui.recordingLayerId && isJustPlayed(ev, now)) continue;
          const kit = s.project.kits.find((k) => k.id === ev.kitId);
          if (!kit) continue;
          const pad = kit.pads[ev.pad];
          const bus: Bus = e.graph.layerBus(l.id, ev.grid);
          bus.gain.gain.value = l.volume * liveBusValue(l.id, 'volume');
          if (isArpKit(kit)) {
            scheduleArpHold({ graph: e.graph, kit, key: projectKey(s.project), pad: ev.pad, grid: ev.grid, bus, start: t, dur: ev.dur * beatDur, origin: startAt, spb: beatDur });
          } else {
            e.graph.trigger(kit, e.buffers.get(kit.id)?.[ev.pad] ?? null, pad, {
              grid: ev.grid, when: t, bus, gainMul: velocityGain(ev), holdFor: pad.mode === 'hold' ? ev.dur * beatDur : undefined,
            });
          }
          playbackFlash(ev, raw.id === s.ui.recordingLayerId ? 'live' : layerIndex.get(raw.id)!, t, t + (pad.mode === 'hold' ? Math.max(0.09, ev.dur * beatDur) : 0.12));
        }
        // audio layers (ADR 0014): the take's segments that start in this window
        const buf = l.audio && !silencedAudioLayers.has(l.id) ? samples.get(l.audio.sampleId) : undefined;
        if (l.audio && buf) {
          const dest = e.graph.vocal.layer(l.id);
          dest.gain.value = l.volume * liveBusValue(l.id, 'volume');
          trackLive(playAudioPass({ ctx: e.ctx, buf, dest, layer: l.audio, cycleStart: startAt, L, spb: beatDur, from, to }));
        }
      }
    }

    scheduledUntil = to;
    if (to >= cycleEnd) {
      // loop boundary: launch a queued scene (#6: scene switches at loop end)
      startAt = cycleEnd;
      const q = store.get().ui.queuedSceneId;
      if (q) {
        updateUi({ sceneId: q, queuedSceneId: null });
        sc = currentScene();
      }
      for (const f of loopListeners) f(startAt);
    }
  }
  updateUi({ beat: positionBeats() });
}

export async function play() {
  await startAudio();
  const e = getEngine();
  if (store.get().ui.playing) return;
  startAt = e.ctx.currentTime + 0.05;
  scheduledUntil = startAt;
  updateUi({ playing: true });
  clearInterval(timer);
  timer = setInterval(tick, 25);
}

export function stop() {
  clearInterval(timer);
  if (store.get().ui.recordingLayerId) stopRecording();
  updateUi({ playing: false, recording: 'off', beat: 0, queuedSceneId: null });
  engine?.graph.stopAll();
  stopAudioLayers();
  // clicks already queued in the look-ahead window would tick after the stop
  for (const c of pendingClicks) if (c.at > (engine?.ctx.currentTime ?? 0)) { try { c.src.stop(); } catch { /* not started */ } }
  pendingClicks.clear();
}

export const togglePlay = () => (store.get().ui.playing ? stop() : play());

/** Overdubbing: recording into an existing layer, pass after pass, until stopped. */
let overdubbing = false;

/**
 * Start or stop recording. A normal take is a new layer, one loop pass long. `overdub` records
 * into the timeline's selected layer (or the last one) instead and keeps going until stopped.
 */
export async function toggleRecord(overdub = false) {
  const s = store.get();
  if (s.ui.recording === 'free') return finishFreeLoop();
  if (s.ui.recording !== 'off') return stopRecording();
  await startAudio();
  const e = getEngine();
  const sc = currentScene();
  let layerId: string;
  if (overdub) {
    const target = cursorLayer(sc.layers.filter((l) => !l.audio), s.ui.selectedLayerId);
    if (!target) { toast('Nothing to overdub yet: record a layer first'); return; }
    layerId = target.id;
    toast(`Overdubbing ${target.name}: press Enter to stop`);
  } else {
    if (s.prefs.freeLoop && !s.ui.playing && sc.layers.length === 0) return startFreeLoop();
    const layer: Layer = {
      id: uid(), name: `Layer ${sc.layers.length + 1}`, events: [], muted: false, solo: false, volume: 1,
      quantize: 16,
    };
    updateScene(sc.id, (x) => ({ ...x, layers: [...x.layers, layer], redo: [] }));
    layerId = layer.id;
  }
  overdubbing = overdub;
  updateUi({ recordingLayerId: layerId });
  if (!s.ui.playing) {
    // 1-bar count-in, then the loop starts
    startAt = e.ctx.currentTime + 0.05 + 4 * spb();
    punchAt = startAt;
    scheduledUntil = e.ctx.currentTime + 0.05;
    const wasMetronome = s.project.metronome;
    if (!wasMetronome) updateProject((p) => ({ ...p, metronome: true }));
    const restore = () => { if (!wasMetronome) updateProject((p) => ({ ...p, metronome: false })); };
    setTimeout(restore, (4 * spb() + 0.1) * 1000 + 50);
    updateUi({ playing: true, recording: 'countin' });
    clearInterval(timer);
    timer = setInterval(tick, 25);
    // during count-in, startAt is in the future: tick only clicks until then
    preRoll();
  } else {
    // punch in at the top of the loop, so every new layer starts from the timeline's beginning
    punchAt = nextTimeAtBeat(0, e.ctx.currentTime);
    updateUi({ recording: 'countin' });
  }
}

// ---------- free first loop & tap tempo ----------
// A scene's first layer can be played with no click and no count-in: the first hit starts the
// loop, Enter on the next "one" closes it, and the BPM and bar count are worked out from that.

interface FreeHit { grid: GridIndex; kitId: string; pad: number; t: number; end?: number; vel: number }
let freeHits: FreeHit[] = [];

function startFreeLoop() {
  freeHits = [];
  updateUi({ recording: 'free', recordingLayerId: null });
  toast('Free loop: play your idea, then press Enter on the next “one”');
}

/** Called from padDown while a free loop is being played. */
function recordFreeHit(grid: GridIndex, kitId: string, pad: number, accent: boolean): FreeHit {
  const hit: FreeHit = { grid, kitId, pad, t: getEngine().ctx.currentTime, vel: accent ? ACCENT_VEL : DEFAULT_VEL };
  freeHits.push(hit);
  return hit;
}

function finishFreeLoop() {
  const e = getEngine();
  const now = e.ctx.currentTime;
  const hits = freeHits;
  freeHits = [];
  updateUi({ recording: 'off' });
  if (!hits.length) return;
  const t0 = hits[0].t;
  const length = now - t0;
  if (length < 0.8) { toast('That loop was too short. Press Enter on the “one” after your idea'); return; }
  const { bars, bpm: guess } = inferLoop(length, hits.map((h) => h.t - t0));
  // a whole-number tempo: the grid then holds steady instead of following the exact Enter press
  const bpm = Math.round(guess);
  const beatsPerSec = bpm / 60;
  const sc = currentScene();
  const layer: Layer = {
    id: uid(), name: 'Layer 1', muted: false, solo: false, volume: 1, quantize: 16,
    events: hits.map((h) => ({
      grid: h.grid, kitId: h.kitId, pad: h.pad, vel: h.vel,
      time: (h.t - t0) * beatsPerSec,
      dur: h.end !== undefined ? Math.max(0.0625, (h.end - h.t) * beatsPerSec) : 0.25,
    })),
  };
  setBpm(bpm);
  updateScene(sc.id, (x) => ({ ...x, bars, layers: [layer], redo: [] }));
  toast(`${bars} bar${bars > 1 ? 's' : ''} at ${Math.round(bpm)} BPM`);
  // keep going: the Enter press is the downbeat of the next pass
  startAt = now;
  scheduledUntil = now;
  updateUi({ playing: true });
  clearInterval(timer);
  timer = setInterval(tick, 25);
  tick();
}

let taps: number[] = [];
/** Tap tempo: BPM follows the median gap of the recent taps; a pause of 2 s starts over. */
export function tapTempo() {
  const now = performance.now();
  if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
  taps.push(now);
  const bpm = tapBpm(taps);
  if (bpm) { setBpm(bpm); toast(`Tap tempo: ${Math.round(bpm)} BPM`); }
}

/** Metronome clicks for the count-in bar (before startAt). */
function preRoll() {
  for (let b = 0; b < 4; b++) scheduleClick(clicks[b === 0 ? 0 : 1], startAt - (4 - b) * spb());
  scheduledUntil = startAt;
}

export function stopRecording() {
  const id = store.get().ui.recordingLayerId;
  updateUi({ recording: 'off', recordingLayerId: null });
  if (!id) return;
  const sc = currentScene();
  const l = sc.layers.find((x) => x.id === id);
  if (l && l.events.length === 0) updateScene(sc.id, (x) => ({ ...x, layers: x.layers.filter((y) => y.id !== id) }));
}

export function undoLayer() {
  const sc = currentScene();
  if (!sc.layers.length) return;
  if (store.get().ui.recordingLayerId === sc.layers.at(-1)!.id) stopRecording();
  updateScene(sc.id, (x) => ({ ...x, layers: x.layers.slice(0, -1), redo: [...x.redo, x.layers.at(-1)!] }));
}

export function patchLayer(id: string, patch: Partial<Layer>) {
  updateScene(currentScene().id, (sc) => ({ ...sc, layers: sc.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
}

export function removeLayer(id: string) {
  if (store.get().ui.recordingLayerId === id) stopRecording();
  updateScene(currentScene().id, (sc) => ({ ...sc, layers: sc.layers.filter((l) => l.id !== id) }));
}

export function redoLayer() {
  const sc = currentScene();
  if (!sc.redo.length) return;
  updateScene(sc.id, (x) => ({ ...x, layers: [...x.layers, x.redo.at(-1)!], redo: x.redo.slice(0, -1) }));
}

export function queueScene(dir: 1 | -1) {
  const s = store.get();
  const scenes = s.project.scenes;
  const from = s.ui.queuedSceneId ?? s.ui.sceneId;
  const i = scenes.findIndex((x) => x.id === from);
  const next = scenes[(i + dir + scenes.length) % scenes.length];
  launchScene(next.id);
}

export function launchScene(id: string) {
  const s = store.get();
  if (id === s.ui.sceneId) return updateUi({ queuedSceneId: null });
  if (!s.ui.playing) return updateUi({ sceneId: id, queuedSceneId: null });
  if (s.ui.recording !== 'off') stopRecording();
  updateUi({ queuedSceneId: id });
}

export function setBpm(bpm: number) {
  const b = Math.min(200, Math.max(50, Math.round(bpm)));
  const e = engine;
  if (e && store.get().ui.playing) {
    // keep the current beat position when tempo changes
    const pos = positionBeats();
    startAt = e.ctx.currentTime - pos * (60 / b);
  }
  updateProject((p) => ({ ...p, bpm: b }));
  e?.graph.setBpm(b);
}

export function setSidechain(v: number) {
  updateProject((p) => ({ ...p, sidechain: v }));
  if (engine) engine.graph.sidechain = v;
}

// ---------- live parameters & gestures (#7) ----------

const focusKey = (f: FocusTarget) => (f.kind === 'master' ? 'master' : f.kind === 'grid' ? `grid${f.grid}` : `layer:${f.layerId}`);
const busValues = new Map<string, Partial<Record<LiveParam, number>>>();

function liveBusValue(layerId: string, p: LiveParam) {
  return busValues.get(`layer:${layerId}`)?.[p] ?? (p === 'volume' ? 1 : 0);
}

export const pitchSemis = (v: number) => Math.round((v - 0.5) * 24);
export const keySemis = (v: number) => Math.round((v - 0.5) * 12);
let keyTimer: ReturnType<typeof setTimeout> | undefined;

/** Seconds until the next bar line (0 when stopped). */
function untilNextBar() {
  if (!store.get().ui.playing || !engine) return 0;
  const pos = positionBeats();
  return ((Math.ceil((pos + 1e-6) / 4) * 4 - pos) * spb());
}

export function setLive(p: LiveParam, raw: number) {
  const v = Math.min(1, Math.max(0, raw));
  const s = store.get();
  const e = getEngine();
  const t = e.ctx.currentTime;
  updateUi((u) => ({ live: { ...u.live, [p]: v } }));
  if (p === 'pitch') { e.graph.pitch = pitchSemis(v); e.graph.retune(t); return; }
  if (p === 'key') {
    // key change lands on the next bar (#7)
    clearTimeout(keyTimer);
    const wait = untilNextBar();
    keyTimer = setTimeout(() => {
      e.graph.keyShift = keySemis(v);
      e.graph.retune();
    }, Math.max(0, wait * 1000 - 30));
    return;
  }
  const f = s.ui.focus;
  const k = focusKey(f);
  busValues.set(k, { ...busValues.get(k), [p]: v });
  const buses: Bus[] =
    f.kind === 'master' ? [e.graph.master]
      : f.kind === 'grid' ? [e.graph.grids[f.grid]]
        : [0, 1].map((g) => e.graph.layerBus(f.layerId, g as GridIndex));
  for (const b of buses) b.set(p, v, t);
}

function applyAllLive() {
  const live = store.get().ui.live;
  const e = engine!;
  e.graph.master.set('volume', live.volume, 0);
  e.graph.master.set('filter', live.filter, 0);
  e.graph.master.set('fx', live.fx, 0);
}

export function cycleLiveParam(dir: 1 | -1) {
  const cur = store.get().ui.liveSelected;
  const i = cur ? LIVE_PARAMS.indexOf(cur) : dir > 0 ? -1 : LIVE_PARAMS.length;
  updateUi({ liveSelected: LIVE_PARAMS[(i + dir + LIVE_PARAMS.length) % LIVE_PARAMS.length] });
}

export function cycleFocus() {
  const s = store.get();
  const sc = currentScene(s);
  const targets: FocusTarget[] = [
    { kind: 'master' }, { kind: 'grid', grid: 0 }, { kind: 'grid', grid: 1 },
    ...sc.layers.map((l) => ({ kind: 'layer' as const, layerId: l.id })),
  ];
  const i = targets.findIndex((t) => focusKey(t) === focusKey(s.ui.focus));
  setFocus(targets[(i + 1) % targets.length]);
}

export function setFocus(f: FocusTarget) {
  // show the focused target's own values on the meters
  const vals = busValues.get(focusKey(f)) ?? {};
  updateUi((u) => ({
    focus: f,
    live: { ...u.live, volume: vals.volume ?? (f.kind === 'master' ? u.live.volume : 1), filter: vals.filter ?? 1, fx: vals.fx ?? 0 },
  }));
  // master meters keep their state
  if (f.kind === 'master') {
    const m = busValues.get('master') ?? {};
    updateUi((u) => ({ live: { ...u.live, volume: m.volume ?? 0.85, filter: m.filter ?? 1, fx: m.fx ?? 0 } }));
  }
}

export const focusLabel = (f: FocusTarget, scenes: Scene[]) => {
  if (f.kind === 'master') return 'Master';
  if (f.kind === 'grid') return f.grid === 0 ? 'Left grid' : 'Right grid';
  const l = scenes.flatMap((s) => s.layers).find((x) => x.id === f.layerId);
  return l ? l.name : 'Layer';
};

export const engineIfStarted = () => engine;
