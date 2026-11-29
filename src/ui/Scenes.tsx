import { LAYER_SHADES } from './Grid';
import { launchScene, loopBeats, redoLayer, setFocus, undoLayer } from '../controller';
import { exportSceneWav, exportStems } from '../export';
import { uid } from '../kits';
import { currentScene, newScene, toast, updateProject, updateScene, updateUi, useStore } from '../store';
import type { Bars, Layer, QuantizeGrid } from '../types';

export function Scenes() {
  const project = useStore((s) => s.project);
  const ui = useStore((s) => s.ui);
  const tw = useStore((s) => s.prefs.trainingWheels);
  const scene = currentScene(useStore((s) => s));
  const L = loopBeats(scene);

  const patchLayer = (id: string, patch: Partial<Layer>) =>
    updateScene(scene.id, (sc) => ({ ...sc, layers: sc.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));

  const addScene = () => {
    const sc = newScene(`Scene ${project.scenes.length + 1}`);
    updateProject((p) => ({ ...p, scenes: [...p.scenes, sc] }));
    if (!ui.playing) updateUi({ sceneId: sc.id });
  };

  const duplicateScene = () => {
    const sc = { ...scene, id: uid(), name: `${scene.name} copy`, layers: scene.layers.map((l) => ({ ...l, id: uid() })), redo: [] };
    updateProject((p) => ({ ...p, scenes: [...p.scenes, sc] }));
  };

  const deleteScene = (id: string) => {
    if (project.scenes.length <= 1) return;
    updateProject((p) => ({ ...p, scenes: p.scenes.filter((s) => s.id !== id) }));
    if (ui.sceneId === id) updateUi({ sceneId: project.scenes.find((s) => s.id !== id)!.id });
  };

  const run = (f: () => Promise<void>, label: string) => { toast(`Rendering ${label}…`); f().catch((e) => toast(`Export failed: ${e.message}`)); };

  return (
    <section className="panel scenes">
      <h2>Scenes</h2>
      <div className="scene-list">
        {project.scenes.map((sc) => (
          <button
            key={sc.id}
            className={`scene ${sc.id === ui.sceneId ? 'current' : ''} ${sc.id === ui.queuedSceneId ? 'queued' : ''}`}
            onClick={() => launchScene(sc.id)}
            title={ui.playing ? 'Queue: launches at the end of the current loop' : 'Select'}
          >
            {sc.name}<small>{sc.bars} bar{sc.bars > 1 ? 's' : ''} · {sc.layers.length} layer{sc.layers.length === 1 ? '' : 's'}</small>
          </button>
        ))}
        <button className="scene add" onClick={addScene}>+ Scene</button>
      </div>

      <div className="row scene-tools">
        <input value={scene.name} onChange={(e) => updateScene(scene.id, (s) => ({ ...s, name: e.target.value }))} aria-label="Scene name" />
        <label>Length
          <select
            value={scene.bars}
            disabled={scene.layers.length > 0}
            title={scene.layers.length ? 'Layers in a scene share one length, set before the first layer' : ''}
            onChange={(e) => updateScene(scene.id, (s) => ({ ...s, bars: +e.target.value as Bars }))}
          >
            {[1, 2, 4, 8].map((b) => <option key={b} value={b}>{b} bar{b > 1 ? 's' : ''}</option>)}
          </select>
        </label>
        <button onClick={duplicateScene}>Duplicate</button>
        <button onClick={() => deleteScene(scene.id)} disabled={project.scenes.length <= 1}>Delete</button>
      </div>

      <div className="loop-bar" aria-label="Loop position">
        <div className="loop-pos" style={{ width: `${(ui.beat / L) * 100}%` }} />
        {Array.from({ length: scene.bars }, (_, i) => <span key={i} style={{ left: `${(i / scene.bars) * 100}%` }} />)}
      </div>

      <h2>Layers <span className="row inline">
        <button onClick={undoLayer} disabled={!scene.layers.length} title="Undo last layer (⌫)">Undo</button>
        <button onClick={redoLayer} disabled={!scene.redo.length}>Redo</button>
      </span></h2>
      {scene.layers.length === 0 && <p className="hint">No layers yet. Press <kbd>Enter</kbd> to record one (1-bar count-in), play pads, then press <kbd>Enter</kbd> again.</p>}
      <ul className="layers">
        {scene.layers.map((l, li) => (
          <li key={l.id} className={ui.focus.kind === 'layer' && ui.focus.layerId === l.id ? 'focused' : ''}>
            <span className="swatch" style={{ background: LAYER_SHADES[li % LAYER_SHADES.length][0] }} title="Colour this layer lights pads with in Live mode" />
            <input className="lname" value={l.name} onChange={(e) => patchLayer(l.id, { name: e.target.value })} aria-label="Layer name" />
            <span className="events">{l.events.length} hits</span>
            <button className={l.muted ? 'on' : ''} onClick={() => patchLayer(l.id, { muted: !l.muted })} title="Mute">M</button>
            <button className={l.solo ? 'on' : ''} onClick={() => patchLayer(l.id, { solo: !l.solo })} title="Solo">S</button>
            <input type="range" min={0} max={1.5} step={0.01} value={l.volume} onChange={(e) => patchLayer(l.id, { volume: +e.target.value })} aria-label="Layer volume" />
            <select
              value={l.quantize ?? ''}
              disabled={tw}
              title={tw ? 'Training wheels: always quantized' : 'Quantize'}
              onChange={(e) => patchLayer(l.id, { quantize: (e.target.value === '' ? null : +e.target.value) as QuantizeGrid })}
            >
              <option value="">Off</option><option value="4">1/4</option><option value="8">1/8</option><option value="16">1/16</option>
            </select>
            <button onClick={() => setFocus({ kind: 'layer', layerId: l.id })} title="Gesture focus on this layer">◎</button>
            <button onClick={() => updateScene(scene.id, (s) => ({ ...s, layers: s.layers.filter((x) => x.id !== l.id) }))} title="Clear layer">✕</button>
          </li>
        ))}
      </ul>

      <div className="row">
        <button onClick={() => run(() => exportSceneWav(scene.id), 'scene')} disabled={!scene.layers.length}>Export scene WAV</button>
        <button onClick={() => run(() => exportStems(scene.id), 'stems')} disabled={!scene.layers.length}>Export stems</button>
      </div>
    </section>
  );
}
