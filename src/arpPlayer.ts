// Arpeggiator playback: single-note buffers, the live runner for a held pad, and
// scheduling a recorded hold as arp notes. Layers still store plain pad events (ADR 0002).
import { activeArp, ARP_GATE, arpNote, arpSteps, stepsPerBeat } from './arp';
import type { Bus, Graph } from './audio/engine';
import { renderInstrumentPads } from './audio/synth';
import { melodicContent } from './kits';
import type { GridIndex, InstrumentId, MelodicKit, PadSettings, ProjectKey } from './types';

// ---------- note buffers ----------

const noteBufs = new Map<string, AudioBuffer>();
const pending = new Map<string, Promise<void>>();
const noteKey = (id: InstrumentId, midi: number) => `${id}:${midi}`;

/** The notes each pad's chord plays, cached per kit content. */
const contentCache = new Map<string, number[][]>();
export function padNotes(kit: MelodicKit, key: ProjectKey, pad: number): number[] {
  const sig = `${kit.instrument}|${kit.mode}|${key.tonic}|${key.scale}`;
  let c = contentCache.get(sig);
  if (!c) { c = melodicContent(kit, key).map((x) => x.notes); contentCache.set(sig, c); }
  return c[pad] ?? [];
}

/** Render a single-note buffer for every note the kit's chord pads can arpeggiate. */
export function prepareArpNotes(kit: MelodicKit, key: ProjectKey): Promise<void> {
  const midis = [...new Set(Array.from({ length: 16 }, (_, i) => padNotes(kit, key, i)).flat())]
    .filter((m) => !noteBufs.has(noteKey(kit.instrument, m)) && !pending.has(noteKey(kit.instrument, m)));
  if (!midis.length) return Promise.all([...pending.values()]).then(() => {});
  const job = renderInstrumentPads(kit.instrument, midis.map((m) => [m])).then((bufs) => {
    midis.forEach((m, i) => { noteBufs.set(noteKey(kit.instrument, m), bufs[i]); pending.delete(noteKey(kit.instrument, m)); });
  });
  for (const m of midis) pending.set(noteKey(kit.instrument, m), job);
  return job;
}

/** Play one arp note, gated to `gate` seconds. Missing buffers are rendered for next time. */
function playNote(graph: Graph, kit: MelodicKit, pad: PadSettings, midi: number, when: number, gate: number, grid: GridIndex, bus?: Bus) {
  const buf = noteBufs.get(noteKey(kit.instrument, midi));
  if (!buf) return;
  // each note is gated like a held pad; it never chokes or pumps
  graph.trigger(kit, buf, { ...pad, mode: 'hold', choke: null, sidechain: false }, { grid, when, bus, holdFor: gate });
}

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

interface Runner { timer: ReturnType<typeof setInterval>; scheduledUntil: number; step: number }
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
  void prepareArpNotes(o.kit, o.key);
  const notes = padNotes(o.kit, o.key, o.pad);
  const ctx = o.graph.ctx;
  const r: Runner = { timer: 0 as unknown as ReturnType<typeof setInterval>, scheduledUntil: ctx.currentTime, step: 0 };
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
      playNote(o.graph, o.kit, o.kit.pads[o.pad], arpNote(notes, arp.pattern, r.step++), s.time, gate, o.grid);
      r.scheduledUntil = s.time + 1e-4; // the next step starts strictly after this one
    }
    first = false;
  };
  tick();
  r.timer = setInterval(tick, 25);
  runners.set(id, r);
}

export function stopLiveArp(id: string) {
  const r = runners.get(id);
  if (!r) return;
  clearInterval(r.timer);
  runners.delete(id);
}

export function stopAllLiveArps() { for (const id of [...runners.keys()]) stopLiveArp(id); }
