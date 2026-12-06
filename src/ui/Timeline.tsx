// Layer timeline under the grids: one lane per layer, hits drawn across the loop, shared playhead.
import { loopBeats, quantizedTime, patchLayer, redoLayer, removeLayer, setFocus, undoLayer } from '../controller';
import { currentScene, store, toast, useStore } from '../store';
import { AudioLane } from './AudioLane';
import { memo, useEffect, useRef, useState } from 'react';
import type { PadEvent, QuantizeGrid } from '../types';
import { color as tokenColor, shadeTokens } from './palette';
import { ACCENT_VEL, DEFAULT_VEL, MAX_SWING, isAccent } from '../groove';
import { cursorLayer, snap, stepBeats } from '../timelineEdit';
import { usePanelKeys } from './panelKeys';
import { timelineBindings } from './timelineKeys';
import './keys.css';

export function Timeline() {
  // narrow selectors: the beat changes every tick and is only read by <Playhead/>
  const recordingLayerId = useStore((s) => s.ui.recordingLayerId);
  const selectedLayerId = useStore((s) => s.ui.selectedLayerId);
  const focus = useStore((s) => s.ui.focus);
  usePanelKeys('timeline', timelineBindings);
  const [rowsFit, setRowsFit] = useState(4);
  const body = useRef<HTMLDivElement>(null);
  // how many layer rows fit: the timeline never scrolls, it shows a window of rows instead
  useEffect(() => {
    const el = body.current!;
    const measure = () => {
      const css = getComputedStyle(el);
      const row = parseFloat(css.getPropertyValue('--tl-row')) || 40;
      const ruler = parseFloat(css.getPropertyValue('--tl-ruler')) || 20;
      setRowsFit(Math.max(1, Math.floor((el.clientHeight - ruler) / row)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scene = useStore((s) => currentScene(s));
  const L = loopBeats(scene);
  const pct = (beats: number) => `${(beats / L) * 100}%`;
  const bars = Array.from({ length: scene.bars }, (_, i) => pct(i * 4));
  const { start, end } = layerWindow(scene.layers.map((l) => l.id), rowsFit, selectedLayerId ?? recordingLayerId ?? (focus.kind === 'layer' ? focus.layerId : null));
  const above = start, below = scene.layers.length - end;
  const cursorId = cursorLayer(scene.layers, selectedLayerId)?.id ?? null;

  return (
    <section className="panel timeline" data-panel="timeline">
      <header className="tl-head">
        <h2>Layers · {scene.name}
          {above > 0 && <small className="hint">↑ {above} more</small>}
          {below > 0 && <small className="hint">↓ {below} more</small>}
        </h2>
        <span className="row inline">
          <button onClick={undoLayer} disabled={!scene.layers.length} title="Undo last layer (⌫)">Undo</button>
          <button onClick={redoLayer} disabled={!scene.redo.length}>Redo</button>
        </span>
      </header>
      <div className="tl-body" ref={body}>
        <div className="tl-row tl-ruler">
          <div className="tl-ctrl" />
          <div className="tl-lane">
            {bars.map((left, i) => <span key={i} className="bar" style={{ left }}>{i + 1}</span>)}
          </div>
        </div>
        {scene.layers.length === 0 && (
          <p className="hint">No layers yet. Press <kbd>Enter</kbd> to record one (1-bar count-in), play pads, then press <kbd>Enter</kbd> again.</p>
        )}
        {scene.layers.slice(start, end).map((l, wi) => {
          const li = start + wi;
          const color = shadeTokens(l.id === recordingLayerId ? 'live' : li)[0];
          return (
            <div key={l.id} className={`tl-row ${focus.kind === 'layer' && focus.layerId === l.id ? 'focused' : ''} ${l.id === selectedLayerId ? 'selected' : ''} ${l.muted ? 'muted' : ''}`}>
              <div className="tl-ctrl">
                <span className="swatch" style={{ background: `var(${color})` }} />
                <input className="lname" value={l.name} onChange={(e) => patchLayer(l.id, { name: e.target.value })} aria-label="Layer name" />
                <button className={l.muted ? 'on' : ''} onClick={() => patchLayer(l.id, { muted: !l.muted })} title="Mute">M</button>
                <button className={l.solo ? 'on' : ''} onClick={() => patchLayer(l.id, { solo: !l.solo })} title="Solo">S</button>
                <input type="range" min={0} max={1.5} step={0.01} value={l.volume} onChange={(e) => patchLayer(l.id, { volume: +e.target.value })} aria-label="Layer volume" title="Volume" />
                <select
                  value={l.quantize ?? ''}
                  title="Quantize"
                  onChange={(e) => patchLayer(l.id, { quantize: (e.target.value === '' ? null : +e.target.value) as QuantizeGrid })}
                >
                  <option value="">Off</option><option value="4">1/4</option><option value="8">1/8</option><option value="16">1/16</option>
                </select>
                <input
                  type="range" className="swing" min={0} max={MAX_SWING} step={0.01} value={l.swing ?? 0}
                  disabled={!l.quantize}
                  onChange={(e) => patchLayer(l.id, { swing: +e.target.value })}
                  aria-label="Swing"
                  title={l.quantize ? `Swing ${Math.round((l.swing ?? 0) * 100)}% (pushes the off-beat ${l.quantize === 16 ? '16ths' : '8ths'} late)` : 'Swing needs quantize on'}
                />
                <button onClick={() => setFocus({ kind: 'layer', layerId: l.id })} title="Gesture focus on this layer">◎</button>
                <button onClick={() => removeLayer(l.id)} title="Clear layer">✕</button>
              </div>
              <div className="tl-lane">
                {bars.map((left, i) => <span key={i} className="bar" style={{ left }} />)}
                {l.audio
                  ? <AudioLane audio={l.audio} loop={L} color={color} />
                  : <LaneHits layerId={l.id} events={l.events} quantize={l.quantize} swing={l.swing ?? 0} loop={L} color={color} />}
                {l.id === cursorId && <Cursor loop={L} step={stepBeats(l.quantize)} />}
              </div>
            </div>
          );
        })}
        {scene.layers.length > 0 && <div className="tl-row tl-play" aria-hidden>
          <div className="tl-ctrl" />
          <div className="tl-lane"><Playhead loop={L} /></div>
        </div>}
      </div>
    </section>
  );
}

/**
 * The rows on show when only `fit` of `ids` fit: a window that keeps `selected` in view
 * (centred where possible), or the newest layers when nothing is selected.
 */
export function layerWindow(ids: string[], fit: number, selected: string | null): { start: number; end: number } {
  const n = ids.length;
  if (n <= fit) return { start: 0, end: n };
  const i = selected ? ids.indexOf(selected) : -1;
  const start = i < 0 ? n - fit : Math.max(0, Math.min(n - fit, i - Math.floor(fit / 2)));
  return { start, end: start + fit };
}

/** The keyboard cursor: one grid step wide, on the cursor layer's lane. */
function Cursor({ loop, step }: { loop: number; step: number }) {
  const t = snap(useStore((s) => s.ui.tlCursor), step, loop);
  return <span className="tl-cursor" style={{ left: `${(t / loop) * 100}%`, width: `${(step / loop) * 100}%` }} aria-hidden />;
}

function Playhead({ loop }: { loop: number }) {
  const beat = useStore((s) => s.ui.beat);
  return <span className="playhead" style={{ left: `${(beat / loop) * 100}%` }} />;
}

interface LaneProps { layerId: string; events: PadEvent[]; quantize: QuantizeGrid; swing: number; loop: number; color: string }

/** Where a hit is drawn in a w x h lane (CSS px). Drawing and hit-testing share it. */
function hitBox(ev: PadEvent, p: Pick<LaneProps, 'quantize' | 'swing' | 'loop'>, w: number, h: number) {
  const t = quantizedTime(ev, p, p.loop);
  const rowH = Math.max(2, h / 32);
  const accent = isAccent(ev.vel);
  const y = ((ev.grid * 16 + ev.pad) / 32) * h;
  return {
    x: (t / p.loop) * w,
    len: Math.max(3, (Math.min(ev.dur, p.loop - t) / p.loop) * w),
    y: accent ? Math.max(0, y - rowH / 2) : y,
    rowH: accent ? rowH * 2 : rowH,
    accent,
  };
}

const DRAG_PX = 4;

/**
 * A lane's hits on one canvas: x = time in the loop, y = which of the 32 pads. Redrawn only when its inputs change.
 * Editing: click empty space to add a hit for the selected pad, click a hit to delete it, drag it to move it
 * (snapped to the layer's grid), Shift-click to toggle an accent.
 */
const LaneHits = memo(function LaneHits(props: LaneProps) {
  const { layerId, events, quantize, swing, loop, color } = props;
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ index: number; x0: number; moved: boolean } | null>(null);
  const [preview, setPreview] = useState<{ index: number; time: number } | null>(null);

  useEffect(() => {
    const cv = ref.current!;
    const draw = () => {
      const dpr = devicePixelRatio || 1;
      const w = cv.clientWidth, h = cv.clientHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const g = cv.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      events.forEach((raw, i) => {
        const ev = preview?.index === i ? { ...raw, time: preview.time } : raw;
        const b = hitBox(ev, { quantize, swing, loop }, w, h);
        g.fillStyle = tokenColor(color);
        g.globalAlpha = preview?.index === i ? 0.6 : 1;
        g.fillRect(b.x, b.y, b.len, b.rowH);
        if (b.accent) { g.fillStyle = tokenColor('--accent-mark'); g.fillRect(b.x, b.y, 2, b.rowH); }
      });
      g.globalAlpha = 1;
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [events, quantize, swing, loop, color, preview]);

  const local = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  };
  /** Loop position under x, snapped to the layer's grid (1/16 when quantize is off). */
  const snapAt = (x: number, w: number) => {
    const step = quantize ? 4 / quantize : 0.25;
    const t = Math.round(((x / w) * loop) / step) * step;
    return ((t % loop) + loop) % loop;
  };
  /** The hit under the pointer: x inside its bar (with slack), nearest row within 8px. Forgiving at small sizes. */
  const hitAt = (x: number, y: number, w: number, h: number) => {
    let best = -1, bestD = Infinity;
    events.forEach((ev, i) => {
      const b = hitBox(ev, { quantize, swing, loop }, w, h);
      if (x < b.x - 4 || x > b.x + b.len + 4) return;
      const d = Math.abs(y - (b.y + b.rowH / 2));
      if (d <= Math.max(8, b.rowH) && d < bestD) { best = i; bestD = d; }
    });
    return best;
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const p = local(e);
    const i = hitAt(p.x, p.y, p.w, p.h);
    if (i >= 0) {
      ref.current!.setPointerCapture(e.pointerId);
      drag.current = { index: i, x0: p.x, moved: false };
      return;
    }
    // empty space: add a hit for the selected pad
    const s = store.get();
    const sel = s.ui.selectedPad;
    if (!sel) { toast('Select a pad first (play or click it), then click the lane to add its hit'); return; }
    const ev: PadEvent = { grid: sel.grid, kitId: s.project.gridKits[sel.grid], pad: sel.pad, time: snapAt(p.x, p.w), dur: 0.25, vel: e.shiftKey ? ACCENT_VEL : DEFAULT_VEL };
    patchLayer(layerId, { events: [...events, ev] });
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = local(e);
    if (!d.moved && Math.abs(p.x - d.x0) < DRAG_PX) return;
    d.moved = true;
    setPreview({ index: d.index, time: snapAt(p.x, p.w) });
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const ev = events[d.index];
    if (d.moved) {
      const p = local(e);
      const time = snapAt(p.x, p.w);
      patchLayer(layerId, { events: events.map((x, i) => (i === d.index ? { ...x, time } : x)) });
    } else if (e.shiftKey) {
      const vel = isAccent(ev.vel) ? DEFAULT_VEL : ACCENT_VEL;
      patchLayer(layerId, { events: events.map((x, i) => (i === d.index ? { ...x, vel } : x)) });
    } else {
      patchLayer(layerId, { events: events.filter((_, i) => i !== d.index) });
    }
    setPreview(null);
  };
  const onCancel = () => { drag.current = null; setPreview(null); };

  return (
    <canvas
      ref={ref} className="hits editable"
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}
      title="Click: add a hit for the selected pad · Click a hit: delete · Drag: move · Shift-click: accent"
    />
  );
});
