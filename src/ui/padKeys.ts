// Pad panel keys (panel mode, Space p): move the selected pad, pick one by its key, and edit
// it and its kit with single letters. Pure helpers live in padEdit.ts.
import { ARP_PATTERNS, ARP_RATES, DEFAULT_ARP } from '../arp';
import { INSTRUMENT_IDS, instrumentName } from '../audio/synth';
import { cycleBank, getEngine, startAudio, toggleArp } from '../controller';
import { GRID_LABELS } from '../keymap';
import { CHOKE_GROUPS, cycle, movePad } from '../padEdit';
import { store, toast, updateProject, updateUi } from '../store';
import { clamp, r2 } from '../timelineEdit';
import type { ArpSettings, GridIndex, Kit, MelodicKit, PadSettings } from '../types';
import type { Binding } from './panelKeys';

const sel = (): { grid: GridIndex; pad: number } => {
  const u = store.get().ui;
  return u.selectedPad ?? { grid: u.activeGrid, pad: 0 };
};
const kitOn = (grid: GridIndex): Kit => {
  const p = store.get().project;
  return p.kits.find((k) => k.id === p.gridKits[grid]) ?? p.kits[0];
};
const select = (grid: GridIndex, pad: number) => updateUi({ selectedPad: { grid, pad }, activeGrid: grid });

function patchKit(id: string, fn: (k: Kit) => Kit) {
  updateProject((p) => ({ ...p, kits: p.kits.map((k) => (k.id === id ? fn(k) : k)) }));
}

/** Change the selected pad's settings and say what changed. */
function setPad(fn: (p: PadSettings) => Partial<PadSettings>, say: (p: PadSettings) => string) {
  const { grid, pad } = sel();
  const kit = kitOn(grid);
  const next = { ...kit.pads[pad], ...fn(kit.pads[pad]) };
  patchKit(kit.id, (k) => ({ ...k, pads: k.pads.map((x, i) => (i === pad ? next : x)) }));
  select(grid, pad);
  toast(`Pad ${pad + 1}: ${say(next)}`);
}

/** Change the melodic kit on the selected grid; other kits get a hint instead. */
function setMelodic(fn: (k: MelodicKit) => Partial<MelodicKit>, say: (k: MelodicKit) => string) {
  const kit = kitOn(sel().grid);
  if (kit.kind !== 'melodic') return toast(`${kit.name} isn't a melodic kit`);
  const next = { ...kit, ...fn(kit) } as MelodicKit;
  patchKit(kit.id, () => next);
  toast(`${next.name}: ${say(next)}`);
}

const arpOf = (k: MelodicKit): ArpSettings => ({ ...DEFAULT_ARP, ...k.arp });

/** Play a pad once so you hear what you picked. Never recorded. */
async function audition(grid: GridIndex, pad: number) {
  await startAudio();
  const e = getEngine();
  const kit = kitOn(grid);
  const v = e.graph.trigger(kit, e.buffers.get(kit.id)?.[pad] ?? null, kit.pads[pad], { grid });
  if (v && kit.pads[pad].mode === 'hold') e.graph.stopVoice(v, e.ctx.currentTime + 0.4);
}

function move(dx: number, dy: number) {
  const { grid, pad } = sel();
  select(grid, movePad(pad, dx, dy));
}

/** ' then a pad key picks that pad (and plays it). */
let picking = 0;
const isPicking = () => Date.now() - picking < 2000;

function pickBindings(): Binding[] {
  return ([0, 1] as const).flatMap((g) => GRID_LABELS[g].map((label, i): Binding => ({
    key: label.toLowerCase(), hint: false, label: `pick pad ${label}`, group: 'select',
    run: () => { picking = 0; select(g, i); void audition(g, i); },
  })));
}

export function padBindings(): Binding[] {
  const own: Binding[] = [
    { key: 'h', display: 'hjkl', label: 'move', group: 'select', run: () => move(-1, 0), repeat: true },
    { key: 'l', hint: false, label: 'right', group: 'select', run: () => move(1, 0), repeat: true },
    { key: 'k', hint: false, label: 'up', group: 'select', run: () => move(0, -1), repeat: true },
    { key: 'j', hint: false, label: 'down', group: 'select', run: () => move(0, 1), repeat: true },
    { key: 'ArrowLeft', hint: false, label: 'left', group: 'select', run: () => move(-1, 0), repeat: true },
    { key: 'ArrowRight', hint: false, label: 'right', group: 'select', run: () => move(1, 0), repeat: true },
    { key: 'ArrowUp', hint: false, label: 'up', group: 'select', run: () => move(0, -1), repeat: true },
    { key: 'ArrowDown', hint: false, label: 'down', group: 'select', run: () => move(0, 1), repeat: true },
    { key: 'g', label: 'other grid', group: 'select', run: () => { const { grid, pad } = sel(); select((1 - grid) as GridIndex, pad); } },
    { key: "'", display: "'+pad", label: 'pick', group: 'select', run: () => { picking = Date.now(); toast('Press a pad key to pick that pad'); } },
    { key: 'Enter', display: '⏎', label: 'play', group: 'select', run: () => { const { grid, pad } = sel(); void audition(grid, pad); } },

    { key: '-', display: '-/+', label: 'gain', group: 'pad', run: () => setPad((p) => ({ gain: r2(clamp(p.gain - 0.05, 0, 1.5)) }), (p) => `gain ${p.gain.toFixed(2)}`), repeat: true },
    { key: '+', hint: false, label: 'gain up', group: 'pad', run: () => setPad((p) => ({ gain: r2(clamp(p.gain + 0.05, 0, 1.5)) }), (p) => `gain ${p.gain.toFixed(2)}`), repeat: true },
    { key: '=', hint: false, label: 'gain up', group: 'pad', run: () => setPad((p) => ({ gain: r2(clamp(p.gain + 0.05, 0, 1.5)) }), (p) => `gain ${p.gain.toFixed(2)}`), repeat: true },
    { key: '[', display: '[/]', label: 'pitch', group: 'pad', run: () => setPad((p) => ({ pitch: clamp(p.pitch - 1, -24, 24) }), (p) => `pitch ${p.pitch > 0 ? '+' : ''}${p.pitch} st`), repeat: true },
    { key: ']', hint: false, label: 'pitch up', group: 'pad', run: () => setPad((p) => ({ pitch: clamp(p.pitch + 1, -24, 24) }), (p) => `pitch ${p.pitch > 0 ? '+' : ''}${p.pitch} st`), repeat: true },
    { key: '<', display: '</>', label: 'pan', group: 'pad', run: () => setPad((p) => ({ pan: r2(clamp(p.pan - 0.1, -1, 1)) }), (p) => `pan ${p.pan.toFixed(1)}`), repeat: true },
    { key: '>', hint: false, label: 'pan right', group: 'pad', run: () => setPad((p) => ({ pan: r2(clamp(p.pan + 0.1, -1, 1)) }), (p) => `pan ${p.pan.toFixed(1)}`), repeat: true },
    { key: 'o', label: 'one-shot/hold', group: 'pad', run: () => setPad((p) => ({ mode: p.mode === 'hold' ? 'oneshot' : 'hold' }), (p) => (p.mode === 'hold' ? 'hold' : 'one-shot')) },
    { key: 'c', label: 'choke', group: 'pad', run: () => setPad((p) => ({ choke: cycle(CHOKE_GROUPS, p.choke) }), (p) => `choke group ${p.choke ?? 'none'}`) },
    { key: 's', label: 'sidechain', group: 'pad', run: () => setPad((p) => ({ sidechain: !p.sidechain }), (p) => `sidechain trigger ${p.sidechain ? 'on' : 'off'}`) },

    { key: 'i', label: 'instrument', group: 'kit', run: () => setMelodic((k) => ({ instrument: cycle(INSTRUMENT_IDS, k.instrument) }), (k) => instrumentName(k.instrument)) },
    { key: 'M', label: 'chord/note', group: 'kit', run: () => setMelodic((k) => ({ mode: k.mode === 'chord' ? 'note' : 'chord' }), (k) => `${k.mode} mode`) },
    { key: 'n', label: 'arp', group: 'kit', run: () => toggleArp(sel().grid) },
    { key: 'P', label: 'arp pattern', group: 'kit', run: () => setMelodic((k) => ({ arp: { ...arpOf(k), on: true, pattern: cycle(ARP_PATTERNS.map((a) => a.id), arpOf(k).pattern) } }), (k) => `arp ${ARP_PATTERNS.find((a) => a.id === k.arp?.pattern)?.name}`) },
    { key: 'R', label: 'arp rate', group: 'kit', run: () => setMelodic((k) => ({ arp: { ...arpOf(k), rate: cycle(ARP_RATES.map((a) => a.id), arpOf(k).rate) } }), (k) => `arp rate ${ARP_RATES.find((a) => a.id === k.arp?.rate)?.name}`) },
    // k is "up" in the 4x4, so the bank pair is J/K
    { key: 'K', display: 'J/K', label: 'bank', group: 'kit', run: () => bank(1) },
    { key: 'J', hint: false, label: 'previous bank', group: 'kit', run: () => bank(-1) },
  ];
  // while picking, pad keys win over the letters above
  return isPicking() ? [...pickBindings(), ...own] : own;
}

function bank(dir: 1 | -1) {
  const grid = sel().grid;
  cycleBank(dir, grid);
  toast(`Bank: ${kitOn(grid).name}`);
}
