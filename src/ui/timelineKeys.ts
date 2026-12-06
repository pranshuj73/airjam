// Timeline keys (panel mode, Space t): a vim-like cursor over the selected layer's grid.
// Pure edits live in timelineEdit.ts; this file reads the store and applies them.
import { loopBeats, patchLayer, redoLayer, removeLayer, undoLayer } from '../controller';
import { MAX_SWING } from '../groove';
import { currentScene, store, toast, updateUi } from '../store';
import {
  addHit, clamp, cursorLayer, deleteAt, hitAtCursor, jumpBeat, lastStep, moveCursor, moveHit, nextQuantize, pasteEvents, quantizeName, r2, snap, stepBeats, toggleAccent,
} from '../timelineEdit';
import type { Layer, PadEvent } from '../types';
import type { Binding } from './panelKeys';

const layerNow = (): Layer | null => {
  const s = store.get();
  return cursorLayer(currentScene(s).layers, s.ui.selectedLayerId);
};
const stepOf = (l: Layer | null) => stepBeats(l?.quantize ?? 16);

function selectLayer(dir: 1 | -1) {
  const s = store.get();
  const layers = currentScene(s).layers;
  if (!layers.length) return toast('No layers yet: press Esc, then Enter to record one');
  const cur = cursorLayer(layers, s.ui.selectedLayerId);
  const i = cur ? layers.indexOf(cur) : layers.length - 1;
  const next = layers[clamp(i + dir, 0, layers.length - 1)];
  updateUi({ selectedLayerId: next.id });
}

function setCursor(fn: (c: number, step: number, loop: number) => number) {
  const l = layerNow();
  const L = loopBeats();
  updateUi((u) => ({ tlCursor: fn(u.tlCursor, stepOf(l), L) }));
}

/** Apply an edit to the cursor layer's events. */
function editEvents(fn: (events: PadEvent[], o: { l: Layer; cursor: number; step: number; loop: number; hit: number }) => PadEvent[] | void) {
  const l = layerNow();
  if (!l) return toast('No layer to edit');
  if (l.audio) return toast('That\'s an audio layer: its hits come from the take, so there\'s nothing to edit here');
  const s = store.get();
  const step = stepOf(l), loop = loopBeats(), cursor = s.ui.tlCursor;
  const hit = hitAtCursor(l.events, cursor, step, loop, s.ui.selectedPad);
  const out = fn(l.events, { l, cursor, step, loop, hit });
  if (out && out !== l.events) patchLayer(l.id, { events: out });
}

function add(accent: boolean) {
  const s = store.get();
  const sel = s.ui.selectedPad;
  if (!sel) return toast('Select a pad first: play it, or pick it in the pad panel (Space p)');
  editEvents((ev, o) => addHit(ev, o.cursor, o.step, o.loop, { grid: sel.grid, pad: sel.pad, kitId: s.project.gridKits[sel.grid] }, accent));
}

function withLayer(fn: (l: Layer) => void) {
  const l = layerNow();
  if (!l) return toast('No layer selected');
  fn(l);
}

let clipboard: PadEvent[] = [];
let pendingDelete = 0;

export function timelineBindings(): Binding[] {
  return [
    { key: 'j', display: 'j/k', label: 'layer', group: 'move', run: () => selectLayer(1), repeat: true },
    { key: 'k', hint: false, label: 'previous layer', group: 'move', run: () => selectLayer(-1), repeat: true },
    { key: 'ArrowDown', hint: false, label: 'next layer', group: 'move', run: () => selectLayer(1), repeat: true },
    { key: 'ArrowUp', hint: false, label: 'previous layer', group: 'move', run: () => selectLayer(-1), repeat: true },
    { key: 'h', display: 'h/l', label: 'step', group: 'move', run: () => setCursor((c, st, L) => moveCursor(c, -1, st, L)), repeat: true },
    { key: 'l', hint: false, label: 'step right', group: 'move', run: () => setCursor((c, st, L) => moveCursor(c, 1, st, L)), repeat: true },
    { key: 'ArrowLeft', hint: false, label: 'step left', group: 'move', run: () => setCursor((c, st, L) => moveCursor(c, -1, st, L)), repeat: true },
    { key: 'ArrowRight', hint: false, label: 'step right', group: 'move', run: () => setCursor((c, st, L) => moveCursor(c, 1, st, L)), repeat: true },
    { key: 'w', display: 'w/b', label: 'beat', group: 'move', run: () => setCursor((c, _st, L) => jumpBeat(c, 1, L)), repeat: true },
    { key: 'b', hint: false, label: 'previous beat', group: 'move', run: () => setCursor((c, _st, L) => jumpBeat(c, -1, L)), repeat: true },
    { key: '0', display: '0/$', label: 'start/end', group: 'move', run: () => setCursor(() => 0) },
    { key: '$', hint: false, label: 'loop end', group: 'move', run: () => setCursor((_c, st, L) => lastStep(st, L)) },

    { key: 'a', label: 'add hit', group: 'hits', run: () => add(false), repeat: true },
    { key: 'A', label: 'add accent', group: 'hits', run: () => add(true), repeat: true },
    { key: 'x', label: 'delete', group: 'hits', run: () => editEvents((ev, o) => (o.hit < 0 ? toast('No hit under the cursor') : deleteAt(ev, o.hit))), repeat: true },
    { key: '.', label: 'accent', group: 'hits', run: () => editEvents((ev, o) => (o.hit < 0 ? toast('No hit under the cursor') : toggleAccent(ev, o.hit))) },
    { key: 'H', display: 'H/L', label: 'move hit', group: 'hits', run: () => moveHitBy(-1), repeat: true },
    { key: 'L', hint: false, label: 'move hit later', group: 'hits', run: () => moveHitBy(1), repeat: true },
    { key: 'y', display: 'y/p', label: 'copy/paste', group: 'hits', run: yank },
    { key: 'p', hint: false, label: 'paste hits', group: 'hits', run: paste },

    { key: 'm', label: 'mute', group: 'layer', run: () => withLayer((l) => { patchLayer(l.id, { muted: !l.muted }); toast(`${l.name}: ${l.muted ? 'unmuted' : 'muted'}`); }) },
    { key: 's', label: 'solo', group: 'layer', run: () => withLayer((l) => { patchLayer(l.id, { solo: !l.solo }); toast(`${l.name}: solo ${l.solo ? 'off' : 'on'}`); }) },
    { key: 'S', hint: false, label: 'solo', group: 'layer', run: () => withLayer((l) => patchLayer(l.id, { solo: !l.solo })) },
    { key: 'q', label: 'quantize', group: 'layer', run: cycleQuantize },
    { key: '[', display: '[/]', label: 'swing', group: 'layer', run: () => swing(-0.05), repeat: true },
    { key: ']', hint: false, label: 'more swing', group: 'layer', run: () => swing(0.05), repeat: true },
    { key: '-', display: '-/+', label: 'volume', group: 'layer', run: () => volume(-0.05), repeat: true },
    { key: '+', hint: false, label: 'louder', group: 'layer', run: () => volume(0.05), repeat: true },
    { key: '=', hint: false, label: 'louder', group: 'layer', run: () => volume(0.05), repeat: true },
    { key: 'd', display: 'dd', label: 'delete layer', group: 'layer', run: deleteLayer },
    { key: 'u', display: 'u/U', label: 'undo/redo layer', group: 'layer', run: undoLayer },
    { key: 'U', hint: false, label: 'redo layer', group: 'layer', run: redoLayer },
  ];
}

function moveHitBy(steps: number) {
  const before = store.get().ui.tlCursor;
  let moved = false;
  editEvents((ev, o) => {
    if (o.hit < 0) { toast('No hit under the cursor'); return; }
    moved = true;
    return moveHit(ev, o.hit, steps, o.step, o.loop);
  });
  // the cursor follows the hit, so repeated H/L keep moving the same one
  if (moved) setCursor((_c, st, L) => moveCursor(snap(before, st, L), steps, st, L));
}

function yank() {
  withLayer((l) => { clipboard = l.events.map((e) => ({ ...e })); toast(`Copied ${l.events.length} hit${l.events.length === 1 ? '' : 's'} from ${l.name}`); });
}

function paste() {
  if (!clipboard.length) return toast('Nothing copied: press y on a layer first');
  withLayer((l) => { if (l.audio) return toast('Can\'t paste hits into an audio layer'); patchLayer(l.id, { events: pasteEvents(l.events, clipboard, loopBeats()) }); toast(`Pasted into ${l.name}`); });
}

function cycleQuantize() {
  withLayer((l) => {
    const q = nextQuantize(l.quantize);
    patchLayer(l.id, { quantize: q });
    toast(`${l.name}: quantize ${quantizeName(q)}`);
  });
}

function swing(d: number) {
  withLayer((l) => {
    if (!l.quantize) return toast('Swing needs quantize on (q)');
    const v = r2(clamp((l.swing ?? 0) + d, 0, MAX_SWING));
    patchLayer(l.id, { swing: v });
    toast(`${l.name}: swing ${Math.round(v * 100)}%`);
  });
}

function volume(d: number) {
  withLayer((l) => {
    const v = r2(clamp(l.volume + d, 0, 1.5));
    patchLayer(l.id, { volume: v });
    toast(`${l.name}: volume ${Math.round(v * 100)}%`);
  });
}

function deleteLayer() {
  withLayer((l) => {
    const now = Date.now();
    if (now - pendingDelete > 1500) { pendingDelete = now; toast(`Press d again to delete ${l.name}`); return; }
    pendingDelete = 0;
    const layers = currentScene().layers;
    const i = layers.indexOf(l);
    removeLayer(l.id);
    const next = layers[i + 1] ?? layers[i - 1];
    updateUi({ selectedLayerId: next && next.id !== l.id ? next.id : null });
    toast(`Deleted ${l.name}`);
  });
}
