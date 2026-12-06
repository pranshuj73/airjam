// Layer timeline under the grids: one lane per layer, hits drawn across the loop, shared playhead.
import { loopBeats, quantizedTime, patchLayer, redoLayer, removeLayer, setFocus, undoLayer } from '../controller';
import { currentScene, useStore } from '../store';
import { memo, useEffect, useRef } from 'react';
import type { PadEvent, QuantizeGrid } from '../types';
import { LAYER_SHADES, LIVE_SHADE } from './Grid';
import { MAX_SWING } from '../groove';

export function Timeline() {
  // narrow selectors: the beat changes every tick and is only read by <Playhead/>
  const recordingLayerId = useStore((s) => s.ui.recordingLayerId);
  const focus = useStore((s) => s.ui.focus);
  const scene = useStore((s) => currentScene(s));
  const L = loopBeats(scene);
  const pct = (beats: number) => `${(beats / L) * 100}%`;
  const bars = Array.from({ length: scene.bars }, (_, i) => pct(i * 4));

  return (
    <section className="panel timeline">
      <header className="tl-head">
        <h2>Layers · {scene.name}</h2>
        <span className="row inline">
          <button onClick={undoLayer} disabled={!scene.layers.length} title="Undo last layer (⌫)">Undo</button>
          <button onClick={redoLayer} disabled={!scene.redo.length}>Redo</button>
        </span>
      </header>
      <div className="tl-body">
        <div className="tl-row tl-ruler">
          <div className="tl-ctrl" />
          <div className="tl-lane">
            {bars.map((left, i) => <span key={i} className="bar" style={{ left }}>{i + 1}</span>)}
          </div>
        </div>
        {scene.layers.length === 0 && (
          <p className="hint">No layers yet. Press <kbd>Enter</kbd> to record one (1-bar count-in), play pads, then press <kbd>Enter</kbd> again.</p>
        )}
        {scene.layers.map((l, li) => {
          const [bg] = LAYER_SHADES[li % LAYER_SHADES.length];
          const color = l.id === recordingLayerId ? LIVE_SHADE[0] : bg;
          return (
            <div key={l.id} className={`tl-row ${focus.kind === 'layer' && focus.layerId === l.id ? 'focused' : ''} ${l.muted ? 'muted' : ''}`}>
              <div className="tl-ctrl">
                <span className="swatch" style={{ background: color }} />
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
                <LaneHits events={l.events} quantize={l.quantize} swing={l.swing ?? 0} loop={L} color={color} />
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

function Playhead({ loop }: { loop: number }) {
  const beat = useStore((s) => s.ui.beat);
  return <span className="playhead" style={{ left: `${(beat / loop) * 100}%` }} />;
}

/** A lane's hits on one canvas: x = time in the loop, y = which of the 32 pads. Redrawn only when its inputs change. */
const LaneHits = memo(function LaneHits({ events, quantize, swing, loop, color }: { events: PadEvent[]; quantize: QuantizeGrid; swing: number; loop: number; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const draw = () => {
      const dpr = devicePixelRatio || 1;
      const w = cv.clientWidth, h = cv.clientHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const g = cv.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      g.fillStyle = color;
      const rowH = Math.max(2, h / 32);
      for (const ev of events) {
        const t = quantizedTime(ev, { quantize, swing }, loop);
        const x = (t / loop) * w;
        const len = Math.max(3, (Math.min(ev.dur, loop - t) / loop) * w);
        g.fillRect(x, ((ev.grid * 16 + ev.pad) / 32) * h, len, rowH);
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [events, quantize, swing, loop, color]);
  return <canvas ref={ref} className="hits" aria-hidden />;
});
