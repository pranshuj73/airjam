// Import & chop (#8): drag-drop or pick a file, mark chops by hand on a zoomable waveform,
// chops auto-fill the user kit's pads, drag chops onto pads to rearrange.
// Every action has a key too (usePanelKeys('chopEditor')): a cursor on the waveform (h/l, w/b
// between hits, +/- zoom), s/e marks and c to make a chop, j/k through chops, p + a pad key to
// place one. The strip at the bottom lists them.
import { set } from 'idb-keyval';
import { useEffect, useMemo, useRef, useState } from 'react';
import { peaks, sliceChop } from '../audio/chops';
import { getEngine, samples, startAudio } from '../controller';
import { uid, userKit } from '../kits';
import { sampleKey, store, toast, updateProject, updateUi, useStore } from '../store';
import type { Chop, UserKit } from '../types';
import { GRID_LABELS } from '../keymap';
import { clamp, evenRegions, followView, hitRegions, listWindow, markRegion, nextOnset, onsetTimes, viewFor, zoomAround, type View } from './chopMath';
import { KeyStrip } from './KeyStrip';
import { type Binding, usePanelKeys } from './panelKeys';

const MAX_SECONDS = 600;

async function importFile(file: File): Promise<string | null> {
  await startAudio();
  const ctx = getEngine().ctx;
  const data = await file.arrayBuffer();
  let buf: AudioBuffer;
  try { buf = await ctx.decodeAudioData(data.slice(0)); } catch { toast(`Can't decode ${file.name}`); return null; }
  if (buf.duration > MAX_SECONDS) { toast('Samples are limited to 10 minutes'); return null; }
  const dup = store.get().project.samples.find((s) => s.name === file.name && Math.abs(s.duration - buf.duration) < 1e-3);
  if (dup) { toast(`${file.name} is already imported`); return dup.id; }
  const id = uid();
  await set(sampleKey(id), data);
  samples.set(id, buf);
  updateProject((p) => ({ ...p, samples: [...p.samples, { id, name: file.name, duration: buf.duration, mime: file.type }] }));
  return id;
}

function targetUserKit(): UserKit {
  const p = store.get().project;
  const onGrid = p.kits.find((k) => k.kind === 'user' && p.gridKits.includes(k.id));
  const any = onGrid ?? p.kits.find((k) => k.kind === 'user');
  if (any && any.kind === 'user') return any;
  const k = userKit();
  updateProject((pp) => ({ ...pp, kits: [...pp.kits, k] }));
  return k;
}

function addChop(sampleId: string, start: number, end: number) {
  const chop: Chop = { id: uid(), sampleId, start, end, fadeIn: true, fadeOut: true, reverse: false, normalize: false };
  const kit = targetUserKit();
  updateProject((p) => ({
    ...p,
    chops: [...p.chops, chop],
    kits: p.kits.map((k) => {
      if (k.id !== kit.id || k.kind !== 'user') return k;
      const slot = k.padChops.indexOf(null);
      return slot < 0 ? k : { ...k, padChops: k.padChops.map((c, i) => (i === slot ? chop.id : c)) };
    }),
  }));
  return chop.id;
}

// Replace a sample's chops with the given regions, in order, on its kit's pads. Splitting again
// replaces the previous chops, reusing the kit they were on. Loading the kit onto a grid is a separate step (loadKit).
function applySplit(sampleId: string, name: string, duration: number, regions: [number, number][]) {
  const n = regions.length;
  if (!n) { toast('No hits found · try more sensitivity or zoom to a busier part'); return; }
  const chops: Chop[] = regions.map(([start, end]) => ({
    id: uid(), sampleId, start, end, fadeIn: true, fadeOut: true, reverse: false, normalize: false,
  }));
  const padChops = Array.from({ length: 16 }, (_, i) => chops[i]?.id ?? null);
  updateProject((p) => {
    // Copies of the same file imported earlier count as this sample too.
    const same = new Set(p.samples.filter((s) => s.id === sampleId || (s.name === name && Math.abs(s.duration - duration) < 1e-3)).map((s) => s.id));
    const old = new Set(p.chops.filter((c) => same.has(c.sampleId)).map((c) => c.id));
    const prev = p.kits.find((k) => k.kind === 'user' && k.padChops.some((c) => c && old.has(c)));
    const kit: UserKit = prev && prev.kind === 'user' ? { ...prev, padChops } : { ...userKit(name.replace(/\.[^.]+$/, '')), padChops };
    const kits = prev
      ? p.kits.map((k) => (k.id === kit.id ? kit : k.kind === 'user' ? { ...k, padChops: k.padChops.map((c) => (c && old.has(c) ? null : c)) } : k))
      : [...p.kits.map((k) => (k.kind === 'user' ? { ...k, padChops: k.padChops.map((c) => (c && old.has(c) ? null : c)) } : k)), kit];
    return { ...p, chops: [...p.chops.filter((c) => !old.has(c.id)), ...chops], kits };
  });
  toast(`Split into ${n} chops`);
}

// The user kit holding a sample's chops, if any.
function kitForSample(sampleId: string): UserKit | undefined {
  const p = store.get().project;
  const ids = new Set(p.chops.filter((c) => c.sampleId === sampleId).map((c) => c.id));
  const k = p.kits.find((k) => k.kind === 'user' && k.padChops.some((c) => c && ids.has(c)));
  return k?.kind === 'user' ? k : undefined;
}

// Loading a kit is when old chopping history stops mattering: any user kit left on neither grid is
// dropped, along with every chop no remaining kit uses.
function loadKit(kitId: string, grid: 0 | 1) {
  updateProject((p) => {
    const gridKits = [...p.gridKits] as [string, string];
    gridKits[grid] = kitId;
    const kits = p.kits.filter((k) => k.kind !== 'user' || gridKits.includes(k.id));
    const used = new Set(kits.flatMap((k) => (k.kind === 'user' ? k.padChops.filter((c): c is string => !!c) : [])));
    return { ...p, gridKits, kits, chops: p.chops.filter((c) => used.has(c.id)) };
  });
  toast(`Loaded on the ${grid === 0 ? 'left' : 'right'} grid`);
}

const patchChop = (id: string, patch: Partial<Chop>) => updateProject((p) => ({ ...p, chops: p.chops.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));

function deleteChop(id: string) {
  updateProject((p) => ({
    ...p,
    chops: p.chops.filter((c) => c.id !== id),
    kits: p.kits.map((k) => (k.kind === 'user' ? { ...k, padChops: k.padChops.map((c) => (c === id ? null : c)) } : k)),
  }));
}

/** Play a stretch of a sample (a chop's settings apply when `chop` is given). */
function previewRange(sampleId: string, start: number, end: number, chop?: Chop) {
  const src = samples.get(sampleId);
  if (!src || end - start < 0.005) return;
  const ctx = getEngine().ctx;
  const node = ctx.createBufferSource();
  node.buffer = sliceChop(ctx, src, chop ?? { id: '', sampleId, start, end, fadeIn: true, fadeOut: true, reverse: false, normalize: false });
  node.connect(getEngine().graph.master.input);
  node.start();
}
const preview = (chop: Chop) => previewRange(chop.sampleId, chop.start, chop.end, chop);

/** Put a chop on pad `pad` of the user kit that holds it (or the sample's kit, or a new one). */
function assignToPad(chopId: string, sampleId: string, pad: number) {
  const p = store.get().project;
  const holder = p.kits.find((k) => k.kind === 'user' && k.padChops.includes(chopId));
  const kit = (holder?.kind === 'user' ? holder : undefined) ?? kitForSample(sampleId) ?? targetUserKit();
  updateProject((pp) => ({
    ...pp,
    kits: pp.kits.map((k) => (k.id === kit.id && k.kind === 'user'
      ? { ...k, padChops: k.padChops.map((c, i) => (i === pad ? chopId : c === chopId ? null : c)) }
      : k)),
  }));
  toast(`Chop on pad ${pad + 1} of "${kit.name}"`);
}

/** Pad index (0..15) for a character typed on a pad key, on either grid. */
function padForChar(ch: string): number | null {
  const up = ch.toUpperCase();
  for (const g of GRID_LABELS) { const i = g.indexOf(up); if (i >= 0) return i; }
  return null;
}
const PAD_CHARS = [...new Set(GRID_LABELS.flat().map((k) => k.toLowerCase()))];

let openOn: string | null = null;
/** Open the chop editor showing one sample (e.g. a fresh resample). */
export function openChopEditor(sampleId: string) {
  openOn = sampleId;
  updateUi({ modal: 'chopEditor' });
}

const CHIP_W = 92; // px per chip in the windowed chop list

export function ChopEditor() {
  const project = useStore((s) => s.project);
  const [sampleId, setSampleId] = useState<string | null>(() => {
    const want = openOn; openOn = null;
    return want && project.samples.some((s) => s.id === want) ? want : project.samples[0]?.id ?? null;
  });
  const [view, setView] = useState<View>([0, 1]);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ kind: 'new' | 'start' | 'end' | 'pan'; x0: number; t0: number; chopId?: string; view0?: View } | null>(null);
  const [ghost, setGhost] = useState<[number, number] | null>(null);
  const [over, setOver] = useState(false);
  const [slices, setSlices] = useState(16);
  const [splitMode, setSplitMode] = useState<'hits' | 'even'>('hits');
  const [sensitivity, setSensitivity] = useState(0.5);
  // keyboard: a cursor on the waveform, s/e marks for a new chop, and "p then a pad key"
  const [cursor, setCursor] = useState(0);
  const [mark, setMark] = useState<{ start?: number; end?: number }>({});
  const [assigning, setAssigning] = useState(false);
  const [listWidth, setListWidth] = useState(800);
  const [, force] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const meta = project.samples.find((s) => s.id === sampleId);
  const buf = sampleId ? samples.get(sampleId) : undefined;
  const chops = project.chops.filter((c) => c.sampleId === sampleId);
  const sel = project.chops.find((c) => c.id === selected);
  const region = markRegion(mark);

  // hits across the whole sample, for w/b (worked out once per sample and sensitivity)
  const onsets = useMemo(() => (buf ? onsetTimes(buf, 0, buf.duration, sensitivity) : []), [buf, sensitivity]);

  useEffect(() => { if (meta) { setView([0, meta.duration]); setCursor(0); setMark({}); } }, [sampleId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void startAudio().then(() => force((n) => n + 1)); }, []);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setListWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // draw
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const w = (c.width = c.clientWidth * devicePixelRatio), h = (c.height = c.clientHeight * devicePixelRatio);
    const g = c.getContext('2d')!;
    const css = getComputedStyle(document.documentElement);
    g.fillStyle = css.getPropertyValue('--wave-bg'); g.fillRect(0, 0, w, h);
    if (!buf) return;
    const [a, b] = view;
    const x = (t: number) => ((t - a) / (b - a)) * w;
    for (const ch of chops) {
      g.fillStyle = ch.id === selected ? css.getPropertyValue('--chop-sel') : css.getPropertyValue('--chop');
      g.fillRect(x(ch.start), 0, x(ch.end) - x(ch.start), h);
    }
    const pending = ghost ?? region;
    if (pending) { g.fillStyle = css.getPropertyValue('--chop-sel'); g.fillRect(x(pending[0]), 0, x(pending[1]) - x(pending[0]), h); }
    const pk = peaks(buf, a, b, Math.floor(w));
    g.fillStyle = css.getPropertyValue('--wave');
    for (let i = 0; i < w; i++) {
      const mn = pk[i * 2], mx = pk[i * 2 + 1];
      g.fillRect(i, h / 2 - mx * h / 2, 1, Math.max(1, (mx - mn) * h / 2));
    }
    g.fillStyle = css.getPropertyValue('--fg');
    g.font = `${11 * devicePixelRatio}px system-ui`;
    chops.forEach((ch) => g.fillText(String(project.chops.indexOf(ch) + 1), x(ch.start) + 4, 14 * devicePixelRatio));
    // marks (dashed) and the keyboard cursor
    const dpr = devicePixelRatio;
    g.fillStyle = css.getPropertyValue('--acc-2');
    for (const m of [mark.start, mark.end]) if (m !== undefined) for (let y = 0; y < h; y += 6 * dpr) g.fillRect(x(m), y, dpr, 3 * dpr);
    g.fillStyle = css.getPropertyValue('--fg');
    g.fillRect(x(cursor) - dpr / 2, 0, dpr, h);
  });

  // ---------- keyboard ----------

  const dur = buf?.duration ?? 0;
  const moveTo = (t: number) => {
    const nt = clamp(t, 0, dur);
    setCursor(nt);
    setView((v) => followView(v, nt, dur));
  };
  const selectChop = (c: Chop | undefined) => {
    if (!c) return;
    setSelected(c.id);
    if (c.sampleId !== sampleId) setSampleId(c.sampleId);
    const d = samples.get(c.sampleId)?.duration ?? dur;
    setCursor(c.start);
    setView((v) => (c.sampleId === sampleId && c.start >= v[0] && c.end <= v[1] ? v : viewFor(c.start, c.end, d)));
  };
  const stepChop = (dir: 1 | -1) => {
    const all = project.chops;
    if (!all.length) return;
    const i = all.findIndex((c) => c.id === selected);
    selectChop(all[i < 0 ? (dir > 0 ? 0 : all.length - 1) : clamp(i + dir, 0, all.length - 1)]);
  };
  const stepSample = (dir: 1 | -1) => {
    const ss = project.samples;
    if (!ss.length) return;
    const i = ss.findIndex((s) => s.id === sampleId);
    setSampleId(ss[(i + dir + ss.length) % ss.length].id);
    setSelected(null);
  };
  const createFromMark = () => {
    if (!sampleId || !region) { toast('Mark a start (s) and an end (e) first'); return; }
    setSelected(addChop(sampleId, region[0], region[1]));
    setMark({});
  };
  const setEdge = (edge: 'start' | 'end') => {
    if (!sel) return;
    const other = edge === 'start' ? sel.end : sel.start;
    patchChop(sel.id, { start: Math.min(cursor, other), end: Math.max(cursor, other) });
  };
  const autoChop = () => {
    if (!meta || !buf) return;
    applySplit(meta.id, meta.name, buf.duration, splitMode === 'hits' ? hitRegions(buf, view[0], view[1], sensitivity) : evenRegions(buf.duration, slices));
  };
  const adjustSplit = (dir: 1 | -1) => {
    if (splitMode === 'hits') setSensitivity((v) => Math.round(clamp(v + dir * 0.05, 0, 1) * 100) / 100);
    else setSlices((n) => clamp(n + dir, 1, 16));
  };
  const toggle = (k: 'fadeIn' | 'fadeOut' | 'reverse' | 'normalize') => { if (sel) patchChop(sel.id, { [k]: !sel[k] }); };
  const kit = meta ? kitForSample(meta.id) : undefined;
  const load = (g: 0 | 1) => { if (kit) loadKit(kit.id, g); else toast('Chop this sample first to make a kit'); };

  usePanelKeys('chopEditor', (): Binding[] => {
    if (assigning) {
      const done = (pad: number | null) => { setAssigning(false); if (pad !== null && sel) assignToPad(sel.id, sel.sampleId, pad); };
      return [
        ...PAD_CHARS.flatMap((c) => [c, c.toUpperCase()]).map((c): Binding => ({ key: c, label: 'assign to pad', run: () => done(padForChar(c)), hidden: true })),
        { key: 'Enter', label: 'cancel', run: () => done(null) },
        { key: 'Backspace', label: 'cancel', run: () => done(null) },
      ];
    }
    const span = view[1] - view[0];
    const b: Binding[] = [
      { key: 'h', label: 'cursor', group: 'move', run: () => moveTo(cursor - span * 0.01), repeat: true },
      { key: 'l', label: 'cursor', group: 'move', run: () => moveTo(cursor + span * 0.01), repeat: true },
      { key: 'ArrowLeft', label: 'cursor', group: 'move', run: () => moveTo(cursor - span * 0.01), repeat: true },
      { key: 'ArrowRight', label: 'cursor', group: 'move', run: () => moveTo(cursor + span * 0.01), repeat: true },
      { key: 'H', label: 'cursor ×10', group: 'move', run: () => moveTo(cursor - span * 0.1), repeat: true },
      { key: 'L', label: 'cursor ×10', group: 'move', run: () => moveTo(cursor + span * 0.1), repeat: true },
      { key: 'w', label: 'next/prev hit', group: 'move', run: () => { const t = nextOnset(onsets, cursor, 1); if (t !== null) moveTo(t); }, repeat: true },
      { key: 'b', label: 'next/prev hit', group: 'move', run: () => { const t = nextOnset(onsets, cursor, -1); if (t !== null) moveTo(t); }, repeat: true },
      { key: 'g', label: 'start/end', group: 'move', run: () => moveTo(0) },
      { key: 'G', label: 'start/end', group: 'move', run: () => moveTo(dur) },
      { key: '+', label: 'zoom in/out', group: 'view', run: () => setView((v) => zoomAround(v, cursor, 0.5, dur)), repeat: true },
      { key: '=', label: 'zoom in/out', group: 'view', run: () => setView((v) => zoomAround(v, cursor, 0.5, dur)), repeat: true },
      { key: '-', label: 'zoom in/out', group: 'view', run: () => setView((v) => zoomAround(v, cursor, 2, dur)), repeat: true },
      { key: 'z', label: 'zoom to chop', group: 'view', run: () => { const r = sel ? [sel.start, sel.end] : region; if (r) setView(viewFor(r[0], r[1], dur)); } },
      { key: 'Z', label: 'whole sample', group: 'view', run: () => setView([0, dur]) },
      { key: 's', label: 'mark start/end', group: 'chop', run: () => setMark((m) => ({ ...m, start: cursor })) },
      { key: 'e', label: 'mark start/end', group: 'chop', run: () => setMark((m) => ({ ...m, end: cursor })) },
      { key: 'c', label: 'make chop', group: 'chop', run: createFromMark },
      { key: 'Enter', label: 'make chop', group: 'chop', run: createFromMark },
      { key: 'j', label: 'next/prev chop', group: 'chop', run: () => stepChop(1), repeat: true },
      { key: 'k', label: 'next/prev chop', group: 'chop', run: () => stepChop(-1), repeat: true },
      { key: 'a', label: 'hear chop', group: 'listen', run: () => { if (sel) preview(sel); else if (region && sampleId) previewRange(sampleId, region[0], region[1]); } },
      { key: 'A', label: 'hear from cursor', group: 'listen', run: () => { if (sampleId) previewRange(sampleId, cursor, Math.min(dur, cursor + 8, Math.max(view[1], cursor + 0.5))); } },
      { key: 'i', label: 'import audio', group: 'sample', run: () => fileInput.current?.click() },
      { key: '[', label: 'prev/next sample', group: 'sample', run: () => stepSample(-1) },
      { key: ']', label: 'prev/next sample', group: 'sample', run: () => stepSample(1) },
      { key: 'm', label: splitMode === 'hits' ? 'auto-chop by hits' : 'auto-chop evenly', group: 'auto', run: () => setSplitMode((m) => (m === 'hits' ? 'even' : 'hits')) },
      { key: '<', label: splitMode === 'hits' ? 'sensitivity' : 'slices', group: 'auto', run: () => adjustSplit(-1), repeat: true },
      { key: '>', label: splitMode === 'hits' ? 'sensitivity' : 'slices', group: 'auto', run: () => adjustSplit(1), repeat: true },
      { key: 'C', label: 'auto-chop', group: 'auto', run: autoChop },
      { key: 'o', label: 'load kit left/right', group: 'kit', run: () => load(0) },
      { key: 'O', label: 'load kit left/right', group: 'kit', run: () => load(1) },
    ];
    if (sel) b.push(
      { key: 'S', label: 'chop start/end here', group: 'edit', run: () => setEdge('start') },
      { key: 'E', label: 'chop start/end here', group: 'edit', run: () => setEdge('end') },
      { key: 'x', label: 'delete chop', group: 'edit', run: () => { deleteChop(sel.id); setSelected(null); } },
      { key: 'r', label: 'reverse', group: 'edit', run: () => toggle('reverse') },
      { key: 'f', label: 'fade in/out', group: 'edit', run: () => toggle('fadeIn') },
      { key: 'F', label: 'fade in/out', group: 'edit', run: () => toggle('fadeOut') },
      { key: 'N', label: 'normalize', group: 'edit', run: () => toggle('normalize') },
      { key: 'p', label: 'put on pad…', group: 'edit', run: () => setAssigning(true) },
    );
    return b;
  });

  // ---------- pointer ----------

  const timeAt = (clientX: number) => {
    const r = canvas.current!.getBoundingClientRect();
    return view[0] + ((clientX - r.left) / r.width) * (view[1] - view[0]);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!buf) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const t = timeAt(e.clientX);
    setCursor(clamp(t, 0, buf.duration));
    const tol = ((view[1] - view[0]) / canvas.current!.clientWidth) * 6;
    if (e.button === 1 || e.shiftKey) return setDrag({ kind: 'pan', x0: e.clientX, t0: t, view0: view });
    for (const c of chops) {
      if (Math.abs(c.start - t) < tol) return setDrag({ kind: 'start', x0: e.clientX, t0: t, chopId: c.id }), setSelected(c.id);
      if (Math.abs(c.end - t) < tol) return setDrag({ kind: 'end', x0: e.clientX, t0: t, chopId: c.id }), setSelected(c.id);
    }
    const inside = chops.find((c) => t > c.start && t < c.end);
    if (inside) { setSelected(inside.id); preview(inside); return; }
    setDrag({ kind: 'new', x0: e.clientX, t0: t });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag || !buf) return;
    const t = Math.min(buf.duration, Math.max(0, timeAt(e.clientX)));
    if (drag.kind === 'new') setGhost([Math.min(drag.t0, t), Math.max(drag.t0, t)]);
    if (drag.kind === 'start' && drag.chopId) patchChop(drag.chopId, { start: t });
    if (drag.kind === 'end' && drag.chopId) patchChop(drag.chopId, { end: t });
    if (drag.kind === 'pan' && drag.view0) {
      const r = canvas.current!.getBoundingClientRect();
      const dt = ((drag.x0 - e.clientX) / r.width) * (drag.view0[1] - drag.view0[0]);
      const span = drag.view0[1] - drag.view0[0];
      const a = Math.min(Math.max(0, drag.view0[0] + dt), buf.duration - span);
      setView([a, a + span]);
    }
  };

  const onPointerUp = () => {
    if (drag?.kind === 'new' && ghost && sampleId && ghost[1] - ghost[0] > 0.02) {
      const id = addChop(sampleId, ghost[0], ghost[1]);
      setSelected(id);
    }
    if ((drag?.kind === 'start' || drag?.kind === 'end') && drag.chopId) {
      const c = store.get().project.chops.find((x) => x.id === drag.chopId);
      if (c && c.start > c.end) patchChop(c.id, { start: c.end, end: c.start });
    }
    setDrag(null); setGhost(null);
  };

  const onWheel = (e: React.WheelEvent) => {
    if (!buf) return;
    const t = timeAt(e.clientX);
    const [a, b] = view;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      const dt = (e.deltaX / 500) * (b - a);
      const na = Math.min(Math.max(0, a + dt), buf.duration - (b - a));
      return setView([na, na + (b - a)]);
    }
    setView(zoomAround(view, t, Math.exp(e.deltaY * 0.002), buf.duration));
  };

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files)) {
      const id = await importFile(f);
      if (id) setSampleId(id);
    }
  };

  // the chop list never scrolls: show the chips that fit around the selected one
  const fit = Math.max(2, Math.floor(listWidth / CHIP_W) - 2);
  const selIndex = project.chops.findIndex((c) => c.id === selected);
  const win = listWindow(project.chops.length, fit, selIndex);
  const fmt = (t: number) => t.toFixed(3);

  return (
    <div className="modal-backdrop" onClick={() => updateUi({ modal: null })}>
      <div
        className={`modal chop-editor ${over ? 'drop' : ''}`}
        data-panel="chopEditor"
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); void onFiles(e.dataTransfer.files); } }}
      >
        <header>
          <h2>Import &amp; chop</h2>
          <button onClick={() => updateUi({ modal: null })} aria-label="Close">✕</button>
        </header>
        <div className="row">
          <label className="file-btn">Import audio…<input ref={fileInput} type="file" accept="audio/*" multiple onChange={(e) => onFiles(e.target.files)} hidden /></label>
          <select value={sampleId ?? ''} onChange={(e) => setSampleId(e.target.value || null)} aria-label="Sample">
            {!project.samples.length && <option value="">No samples yet</option>}
            {project.samples.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.duration.toFixed(1)}s)</option>)}
          </select>
          <span className="hint">or drop files here · max 10 min</span>
        </div>
        {meta && buf && (
          <div className="row">
            <select value={splitMode} onChange={(e) => setSplitMode(e.target.value as 'hits' | 'even')} aria-label="Auto-chop mode">
              <option value="hits">Chop at each hit</option>
              <option value="even">Split evenly</option>
            </select>
            {splitMode === 'hits' ? (<>
              <label title="Higher finds quieter, softer hits">Sensitivity <input type="range" min={0} max={1} step={0.05} value={sensitivity} onChange={(e) => setSensitivity(+e.target.value)} /></label>
              <button className="primary" onClick={autoChop}>Auto-chop</button>
              <span className="hint">finds up to 16 sounds in the visible part ({view[0].toFixed(1)}–{view[1].toFixed(1)}s) · replaces this sample's chops</span>
            </>) : (<>
              <input type="number" min={1} max={16} value={slices} aria-label="Number of slices"
                onChange={(e) => setSlices(Math.min(16, Math.max(1, Math.round(Number(e.target.value)) || 1)))} style={{ width: '4em' }} />
              <span>chops</span>
              <button className="primary" onClick={autoChop}>Split</button>
              <span className="hint">{(buf.duration / slices).toFixed(3)}s each · replaces this sample's chops</span>
            </>)}
          </div>
        )}
        {meta && !buf && <p className="hint">Decoding…</p>}
        <canvas
          ref={canvas}
          className="wave"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onWheel={onWheel}
        />
        <p className="chop-status">
          {assigning
            ? <span className="assigning">Put chop {selIndex + 1} on which pad? Press its pad key (⏎ cancels)</span>
            : <>cursor <b>{fmt(cursor)}s</b> · view {view[0].toFixed(2)}–{view[1].toFixed(2)}s
              {(mark.start !== undefined || mark.end !== undefined) && <> · mark <b>{mark.start !== undefined ? fmt(mark.start) : '…'}–{mark.end !== undefined ? fmt(mark.end) : '…'}</b>{region ? ' (c makes the chop)' : ''}</>}
              {' '}· drag to mark · drag an edge to adjust · scroll to zoom · shift-drag to pan</>}
        </p>

        {sel && (
          <div className="row chop-tools">
            <b>Chop {selIndex + 1}</b>
            <span>{fmt(sel.start)}–{fmt(sel.end)}s</span>
            <label><input type="checkbox" checked={sel.fadeIn} onChange={(e) => patchChop(sel.id, { fadeIn: e.target.checked })} /> Fade in</label>
            <label><input type="checkbox" checked={sel.fadeOut} onChange={(e) => patchChop(sel.id, { fadeOut: e.target.checked })} /> Fade out</label>
            <label><input type="checkbox" checked={sel.reverse} onChange={(e) => patchChop(sel.id, { reverse: e.target.checked })} /> Reverse</label>
            <label><input type="checkbox" checked={sel.normalize} onChange={(e) => patchChop(sel.id, { normalize: e.target.checked })} /> Normalize</label>
            <button onClick={() => preview(sel)}>▶ Preview</button>
            <button onClick={() => { deleteChop(sel.id); setSelected(null); }}>Delete</button>
          </div>
        )}

        <h3>All chops <span className="hint">drag onto a user-kit pad, or select one and press p then a pad key</span></h3>
        <div className="chip-list" ref={list}>
          {win.start > 0 && <span className="chip more">‹ {win.start} more</span>}
          {project.chops.slice(win.start, win.end).map((c, j) => (
            <span
              key={c.id}
              className={`chip ${c.id === selected ? 'sel' : ''}`}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/airjam-chop', c.id)}
              onClick={() => { selectChop(c); preview(c); }}
            >
              {win.start + j + 1} · {(c.end - c.start).toFixed(2)}s
            </span>
          ))}
          {win.end < project.chops.length && <span className="chip more">{project.chops.length - win.end} more ›</span>}
          {!project.chops.length && <span className="hint">No chops yet.</span>}
        </div>

        {meta && (() => {
          const on = (g: 0 | 1) => kit && project.gridKits[g] === kit.id;
          return (
            <footer className="modal-actions">
              <span className="hint">{kit ? `Kit "${kit.name}" · ${on(0) ? 'on left grid' : on(1) ? 'on right grid' : 'not loaded'}` : 'Split or chop this sample to make a kit'}</span>
              <button className="primary" onClick={() => load(0)} disabled={!kit || on(0)}>Load on left grid</button>
              <button className="primary" onClick={() => load(1)} disabled={!kit || on(1)}>Load on right grid</button>
            </footer>
          );
        })()}
        <KeyStrip owner="chopEditor" />
      </div>
    </div>
  );
}
