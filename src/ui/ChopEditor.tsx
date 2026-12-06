// Import & chop (#8): drag-drop or pick a file, mark chops by hand on a zoomable waveform,
// chops auto-fill the user kit's pads, drag chops onto pads to rearrange.
import { set } from 'idb-keyval';
import { useEffect, useRef, useState } from 'react';
import { peaks, sliceChop } from '../audio/chops';
import { getEngine, samples, startAudio } from '../controller';
import { uid, userKit } from '../kits';
import { sampleKey, store, toast, updateProject, updateUi, useStore } from '../store';
import type { Chop, UserKit } from '../types';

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

const evenRegions = (duration: number, n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => [(i * duration) / n, ((i + 1) * duration) / n]);

// Find where each sound starts (energy jumps) between a and b seconds, and return up to 16 regions,
// each running from its hit until the next hit or until the sound has faded. sensitivity is 0..1.
function hitRegions(buf: AudioBuffer, a: number, b: number, sensitivity: number): [number, number][] {
  const sr = buf.sampleRate, hop = 256, win = 512;
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  const i0 = Math.floor(a * sr), i1 = Math.min(Math.floor(b * sr), buf.length - win);
  const db: number[] = [];
  for (let i = i0; i < i1; i += hop) {
    let e = 0;
    for (const d of chans) for (let j = 0; j < win; j++) e += d[i + j] * d[i + j];
    db.push(10 * Math.log10(e / (win * chans.length) + 1e-10));
  }
  if (!db.length) return [];
  const top = Math.max(...db), floor = top - 40;
  const rise = 12 - sensitivity * 9; // dB jump over the recent level needed to count as a hit
  const minGap = Math.round((0.06 * sr) / hop);
  const hits: { f: number; strength: number }[] = [];
  const at = (f: number) => (f < 0 ? -100 : db[f]);
  for (let f = 0; f < db.length; f++) {
    if (db[f] < floor || db[f] < at(f - 1)) continue;
    let before = Infinity;
    for (let k = 1; k <= 8; k++) before = Math.min(before, at(f - k)); // ~50ms back, so slow attacks count too
    const jump = db[f] - before;
    if (jump < rise) continue;
    const last = hits[hits.length - 1];
    if (last && f - last.f < minGap) { last.strength = Math.max(last.strength, jump); continue; }
    hits.push({ f, strength: jump });
  }
  const kept = [...hits].sort((x, y) => y.strength - x.strength).slice(0, 16).sort((x, y) => x.f - y.f);
  const t = (f: number) => a + (f * hop) / sr;
  return kept.map((h, k) => {
    const next = k + 1 < kept.length ? kept[k + 1].f : db.length;
    let peak = h.f;
    for (let f = h.f; f < Math.min(next, h.f + 8); f++) if (db[f] > db[peak]) peak = f;
    let end = peak;
    while (end < next && db[end] > db[peak] - 30) end++;
    return [Math.max(a, t(h.f) - 0.005), Math.min(b, t(end))] as [number, number];
  }).filter(([s, e]) => e - s > 0.03);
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

function preview(chop: Chop) {
  const src = samples.get(chop.sampleId);
  if (!src) return;
  const ctx = getEngine().ctx;
  const node = ctx.createBufferSource();
  node.buffer = sliceChop(ctx, src, chop);
  node.connect(getEngine().graph.master.input);
  node.start();
}

let openOn: string | null = null;
/** Open the chop editor showing one sample (e.g. a fresh resample). */
export function openChopEditor(sampleId: string) {
  openOn = sampleId;
  updateUi({ modal: 'chopEditor' });
}

export function ChopEditor() {
  const project = useStore((s) => s.project);
  const [sampleId, setSampleId] = useState<string | null>(() => {
    const want = openOn; openOn = null;
    return want && project.samples.some((s) => s.id === want) ? want : project.samples[0]?.id ?? null;
  });
  const [view, setView] = useState<[number, number]>([0, 1]);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ kind: 'new' | 'start' | 'end' | 'pan'; x0: number; t0: number; chopId?: string; view0?: [number, number] } | null>(null);
  const [ghost, setGhost] = useState<[number, number] | null>(null);
  const [over, setOver] = useState(false);
  const [slices, setSlices] = useState(16);
  const [splitMode, setSplitMode] = useState<'hits' | 'even'>('hits');
  const [sensitivity, setSensitivity] = useState(0.5);
  const [, force] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);

  const meta = project.samples.find((s) => s.id === sampleId);
  const buf = sampleId ? samples.get(sampleId) : undefined;
  const chops = project.chops.filter((c) => c.sampleId === sampleId);
  const sel = project.chops.find((c) => c.id === selected);

  useEffect(() => { if (meta) setView([0, meta.duration]); }, [sampleId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void startAudio().then(() => force((n) => n + 1)); }, []);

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
    if (ghost) { g.fillStyle = css.getPropertyValue('--chop-sel'); g.fillRect(x(ghost[0]), 0, x(ghost[1]) - x(ghost[0]), h); }
    const pk = peaks(buf, a, b, Math.floor(w));
    g.fillStyle = css.getPropertyValue('--wave');
    for (let i = 0; i < w; i++) {
      const mn = pk[i * 2], mx = pk[i * 2 + 1];
      g.fillRect(i, h / 2 - mx * h / 2, 1, Math.max(1, (mx - mn) * h / 2));
    }
    g.fillStyle = css.getPropertyValue('--fg');
    g.font = `${11 * devicePixelRatio}px system-ui`;
    chops.forEach((ch) => g.fillText(String(project.chops.indexOf(ch) + 1), x(ch.start) + 4, 14 * devicePixelRatio));
  });

  const timeAt = (clientX: number) => {
    const r = canvas.current!.getBoundingClientRect();
    return view[0] + ((clientX - r.left) / r.width) * (view[1] - view[0]);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!buf) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const t = timeAt(e.clientX);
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
    const k = Math.exp(e.deltaY * 0.002);
    const span = Math.min(buf.duration, Math.max(0.05, (b - a) * k));
    let na = t - ((t - a) / (b - a)) * span;
    na = Math.min(Math.max(0, na), buf.duration - span);
    setView([na, na + span]);
  };

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files)) {
      const id = await importFile(f);
      if (id) setSampleId(id);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => updateUi({ modal: null })}>
      <div
        className={`modal chop-editor ${over ? 'drop' : ''}`}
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
          <label className="file-btn">Import audio…<input type="file" accept="audio/*" multiple onChange={(e) => onFiles(e.target.files)} hidden /></label>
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
              <button className="primary" onClick={() => applySplit(meta.id, meta.name, buf.duration, hitRegions(buf, view[0], view[1], sensitivity))}>Auto-chop</button>
              <span className="hint">finds up to 16 sounds in the visible part ({view[0].toFixed(1)}–{view[1].toFixed(1)}s) · zoom to the bit you want · replaces this sample's chops</span>
            </>) : (<>
              <input type="number" min={1} max={16} value={slices} aria-label="Number of slices"
                onChange={(e) => setSlices(Math.min(16, Math.max(1, Math.round(Number(e.target.value)) || 1)))} style={{ width: '4em' }} />
              <span>chops</span>
              <button className="primary" onClick={() => applySplit(meta.id, meta.name, buf.duration, evenRegions(buf.duration, slices))}>Split</button>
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
        <p className="hint">Drag to mark a chop · drag a chop's edge to adjust · click a chop to hear it · scroll to zoom · shift-drag to pan.
          {buf && <> View {view[0].toFixed(2)}–{view[1].toFixed(2)}s <button onClick={() => setView([0, buf.duration])}>Zoom out</button></>}</p>

        {sel && (
          <div className="row chop-tools">
            <b>Chop {project.chops.indexOf(sel) + 1}</b>
            <span>{sel.start.toFixed(3)}–{sel.end.toFixed(3)}s</span>
            <label><input type="checkbox" checked={sel.fadeIn} onChange={(e) => patchChop(sel.id, { fadeIn: e.target.checked })} /> Fade in</label>
            <label><input type="checkbox" checked={sel.fadeOut} onChange={(e) => patchChop(sel.id, { fadeOut: e.target.checked })} /> Fade out</label>
            <label><input type="checkbox" checked={sel.reverse} onChange={(e) => patchChop(sel.id, { reverse: e.target.checked })} /> Reverse</label>
            <label><input type="checkbox" checked={sel.normalize} onChange={(e) => patchChop(sel.id, { normalize: e.target.checked })} /> Normalize</label>
            <button onClick={() => preview(sel)}>▶ Preview</button>
            <button onClick={() => { deleteChop(sel.id); setSelected(null); }}>Delete</button>
          </div>
        )}

        <h3>All chops <span className="hint">drag onto a user-kit pad</span></h3>
        <div className="chip-list">
          {project.chops.map((c, i) => (
            <span
              key={c.id}
              className={`chip ${c.id === selected ? 'sel' : ''}`}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/airjam-chop', c.id)}
              onClick={() => { setSampleId(c.sampleId); setSelected(c.id); preview(c); }}
            >
              {i + 1} · {(c.end - c.start).toFixed(2)}s
            </span>
          ))}
          {!project.chops.length && <span className="hint">No chops yet.</span>}
        </div>

        {meta && (() => {
          const kit = kitForSample(meta.id);
          const on = (g: 0 | 1) => kit && project.gridKits[g] === kit.id;
          return (
            <footer className="modal-actions">
              <span className="hint">{kit ? `Kit "${kit.name}" · ${on(0) ? 'on left grid' : on(1) ? 'on right grid' : 'not loaded'}` : 'Split or chop this sample to make a kit'}</span>
              <button className="primary" onClick={() => kit && loadKit(kit.id, 0)} disabled={!kit || on(0)}>Load on left grid</button>
              <button className="primary" onClick={() => kit && loadKit(kit.id, 1)} disabled={!kit || on(1)}>Load on right grid</button>
            </footer>
          );
        })()}
      </div>
    </div>
  );
}
