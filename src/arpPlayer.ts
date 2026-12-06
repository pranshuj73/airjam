// Arpeggiator playback: single-note buffers, the live runner for a held pad, and
// scheduling a recorded hold as arp notes. Layers still store plain pad events (ADR 0002).
import { activeArp, ARP_GATE, arpNote, arpSteps, stepsPerBeat } from './arp';
import type { Bus, Graph, Voice } from './audio/engine';
import { renderInstrumentPads } from './audio/synth';
import { melodicContent } from './kits';
import type { GridIndex, MelodicKit, PadSettings, ProjectKey } from './types';

// ---------- note buffers ----------

const noteBufs = new Map<string, AudioBuffer>();
const pending = new Map<string, Promise<void>>();
/** Single-note buffers are per instrument, and per palm mute for guitars (it changes the sound). */
const noteKey = (kit: MelodicKit, midi: number) => `${kit.instrument}${kit.guitar?.palmMute ? ':pm' : ''}:${midi}`;

/** The notes each pad's chord plays, cached per kit content. */
const contentCache = new Map<string, number[][]>();
export function padNotes(kit: MelodicKit, key: ProjectKey, pad: number): number[] {
  const sig = `${kit.instrument}|${kit.mode}|${key.tonic}|${key.scale}|${kit.guitar?.power ? 'power' : ''}`;
  let c = contentCache.get(sig);
  if (!c) { c = melodicContent(kit, key).map((x) => x.notes); contentCache.set(sig, c); }
  return c[pad] ?? [];
}

/** Render a single-note buffer for every note the kit's chord pads can arpeggiate. */
export function prepareArpNotes(kit: MelodicKit, key: ProjectKey): Promise<void> {
  const midis = [...new Set(Array.from({ length: 16 }, (_, i) => padNotes(kit, key, i)).flat())]
    .filter((m) => !noteBufs.has(noteKey(kit, m)) && !pending.has(noteKey(kit, m)));
  if (!midis.length) return Promise.all([...pending.values()]).then(() => {});
  const job = renderInstrumentPads(kit.instrument, midis.map((m) => [m]), { palmMute: kit.guitar?.palmMute }).then((bufs) => {
    midis.forEach((m, i) => { noteBufs.set(noteKey(kit, m), bufs[i]); pending.delete(noteKey(kit, m)); });
  });
  for (const m of midis) pending.set(noteKey(kit, m), job);
  return job;
}

/** True when every note this pad arpeggiates has its buffer. */
const notesReady = (kit: MelodicKit, key: ProjectKey, pad: number) =>
  padNotes(kit, key, pad).every((m) => noteBufs.has(noteKey(kit, m)));

/** Play one arp note, gated to `gate` seconds. Missing buffers are rendered for next time. */
export function playArpNote(graph: Graph, kit: MelodicKit, pad: PadSettings, midi: number, when: number, gate: number, grid: GridIndex, bus?: Bus, gainMul?: number): Voice | null {
  const buf = noteBufs.get(noteKey(kit, midi));
  if (!buf) return null;
  // each note is gated like a held pad; it never chokes or pumps
  return graph.trigger(kit, buf, { ...pad, mode: 'hold', choke: null, sidechain: false }, { grid, when, bus, gainMul, holdFor: gate });
}
const playNote = playArpNote;

// ---------- recorded holds ----------

/** Schedule a recorded hold of an arp kit's chord pad as arp notes, from `start` for `dur` seconds. */
export function scheduleArpHold(o: {
  graph: Graph; kit: MelodicKit; key: ProjectKey; pad: number; grid: GridIndex; bus?: Bus;
  start: number; dur: number; origin: number; spb: number;
}) {
  const arp = activeArp(o.kit);
  if (!arp) return;
  const gate = (o.spb / stepsPerBeat(arp.rate)) * ARP_GATE;
  const steps = arpSteps({ notes: padNotes(o.kit, o.key, o.pad), settings: arp, start: o.start, end: o.start + o.dur, origin: o.origin, spb: o.spb });
  for (const s of steps) playNote(o.graph, o.kit, o.kit.pads[o.pad], s.midi, s.time, gate, o.grid, o.bus);
}

// ---------- live: a pad held down ----------

const LOOKAHEAD = 0.12;
/** A press this late still plays the step it meant. */
const LATE_PRESS = 0.03;

interface Runner { timer?: ReturnType<typeof setInterval>; scheduledUntil: number; step: number; voices: Voice[]; graph: Graph }
const runners = new Map<string, Runner>();

/**
 * Start arpeggiating a held chord pad. `clock()` gives the step grid anchor (the loop's beat 0
 * while the transport plays, the press time when it doesn't) and seconds per beat, read on
 * every tick so tempo changes apply at once.
 */
export function startLiveArp(id: string, o: {
  graph: Graph; kit: MelodicKit; key: ProjectKey; pad: number; grid: GridIndex; clock: () => { origin: number; spb: number };
}) {
  stopLiveArp(id);
  const arp = activeArp(o.kit);
  if (!arp) return;
  const notes = padNotes(o.kit, o.key, o.pad);
  const ctx = o.graph.ctx;
  const r: Runner = { scheduledUntil: ctx.currentTime, step: 0, voices: [], graph: o.graph };
  runners.set(id, r);
  let first = true;
  const tick = () => {
    const { origin, spb } = o.clock();
    const now = ctx.currentTime;
    // never schedule into the past (a throttled timer would otherwise fire a burst)
    const start = Math.max(r.scheduledUntil, now);
    const steps = arpSteps({ notes, settings: arp, start, end: now + LOOKAHEAD, origin, spb, tolerance: first ? LATE_PRESS : 0 });
    const gate = (spb / stepsPerBeat(arp.rate)) * ARP_GATE;
    for (const s of steps) {
      // the pattern counts from the press, not from the step grid
      const v = playNote(o.graph, o.kit, o.kit.pads[o.pad], arpNote(notes, arp.pattern, r.step++), s.time, gate, o.grid);
      if (v) r.voices.push(v);
      r.scheduledUntil = s.time + 1e-4; // the next step starts strictly after this one
    }
    first = false;
    r.voices = r.voices.filter((v) => v.start > now);
  };
  const begin = () => {
    if (runners.get(id) !== r) return; // released while the notes were rendering
    tick();
    r.timer = setInterval(tick, 25);
  };
  // Right after the arp is switched on its note sounds may still be rendering: start on the
  // first step after they're ready instead of playing silent steps.
  if (notesReady(o.kit, o.key, o.pad)) begin();
  else void prepareArpNotes(o.kit, o.key).then(() => { r.scheduledUntil = ctx.currentTime; begin(); });
}

export function stopLiveArp(id: string) {
  const r = runners.get(id);
  if (!r) return;
  clearInterval(r.timer);
  runners.delete(id);
  // notes already queued in the look-ahead window would sound after release
  for (const v of r.voices) r.graph.cancelPending(v);
}

export function stopAllLiveArps() { for (const id of [...runners.keys()]) stopLiveArp(id); }
