// Arpeggiator maths: which note plays on which step. Pure, so it is unit-tested;
// arpPlayer.ts turns it into sound on the BPM clock.
import type { ArpPattern, ArpRate, ArpSettings, Kit, MelodicKit } from './types';

export const ARP_PATTERNS: { id: ArpPattern; name: string }[] = [
  { id: 'up', name: 'Up' }, { id: 'down', name: 'Down' }, { id: 'updown', name: 'Up-down' }, { id: 'random', name: 'Random' },
];
export const ARP_RATES: { id: ArpRate; name: string }[] = [
  { id: '8', name: '1/8' }, { id: '16', name: '1/16' }, { id: '8t', name: '1/8 triplet' },
];
export const DEFAULT_ARP: ArpSettings = { on: false, pattern: 'up', rate: '16' };

/** Fraction of a step each arp note sounds for. */
export const ARP_GATE = 0.85;

/** The kit's arp settings when the arp is playing its chord pads, else null. */
export function activeArp(kit: Kit): ArpSettings | null {
  return kit.kind === 'melodic' && kit.mode === 'chord' && kit.arp?.on ? kit.arp : null;
}

export const isArpKit = (kit: Kit): kit is MelodicKit => activeArp(kit) !== null;

export function stepsPerBeat(rate: ArpRate): number {
  return rate === '8' ? 2 : rate === '8t' ? 3 : 4;
}

/** Small deterministic hash, so a "random" arp repeats identically every loop. */
function hash(n: number): number {
  let x = (n + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** The note the arp plays on its `step`-th step (0 = the first step after the pad went down). */
export function arpNote(notes: number[], pattern: ArpPattern, step: number): number {
  const up = [...notes].sort((a, b) => a - b);
  if (!up.length) return 0;
  let seq: number[];
  switch (pattern) {
    case 'up': seq = up; break;
    case 'down': seq = [...up].reverse(); break;
    case 'updown': seq = up.length <= 2 ? up : [...up, ...up.slice(1, -1).reverse()]; break;
    case 'random': return up[hash(step) % up.length];
  }
  return seq[step % seq.length];
}

export interface ArpStep { time: number; midi: number }

/**
 * Arp notes for a chord held from `start` to `end` (seconds), on a step grid anchored at
 * `origin` (the loop's beat 0, so steps line up with the beat). A step up to `tolerance`
 * seconds before `start` still counts: a press a touch late lands on the step it meant.
 */
export function arpSteps(o: {
  notes: number[]; settings: Pick<ArpSettings, 'pattern' | 'rate'>; start: number; end: number; origin: number; spb: number; tolerance?: number;
}): ArpStep[] {
  const step = o.spb / stepsPerBeat(o.settings.rate);
  const first = Math.ceil((o.start - (o.tolerance ?? 0) - o.origin) / step - 1e-9);
  const out: ArpStep[] = [];
  for (let k = first, i = 0; o.origin + k * step < o.end; k++, i++) {
    out.push({ time: Math.max(o.start, o.origin + k * step), midi: arpNote(o.notes, o.settings.pattern, i) });
  }
  return out;
}
