import { launchScene } from '../controller';
import { exportSceneWav, exportStems } from '../export';
import { GROOVES, insertGroove } from '../grooves';
import { resampleScene } from '../resample';
import { uid } from '../kits';
import { currentScene, newScene, toast, updateProject, updateScene, updateUi, useStore } from '../store';
import type { Bars } from '../types';

export function Scenes() {
  const project = useStore((s) => s.project);
  const ui = useStore((s) => s.ui);
  const scene = currentScene(useStore((s) => s));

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
    <section className="panel scenes" data-panel="scenes">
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

      <div className="row">
        <select
          value=""
          onChange={(e) => { if (e.target.value) insertGroove(e.target.value); }}
          aria-label="Add a starter groove"
          title="Drop a ready-made pattern into this scene as a new layer"
        >
          <option value="">+ Starter groove…</option>
          {GROOVES.map((g) => <option key={g.id} value={g.id}>{g.name} · {g.bars} bar{g.bars > 1 ? 's' : ''} · {g.bpm} BPM</option>)}
        </select>
      </div>

      <div className="row">
        <button onClick={() => run(() => exportSceneWav(scene.id), 'scene')} disabled={!scene.layers.length}>Export scene WAV</button>
        <button onClick={() => run(() => exportStems(scene.id), 'stems')} disabled={!scene.layers.length}>Export stems</button>
        <button
          onClick={() => resampleScene(scene.id).catch((e) => toast(`Resample failed: ${e.message}`))}
          disabled={!scene.layers.length}
          title="Bounce one loop of this scene to a sample and open it in the chop editor"
        >Resample → chop</button>
      </div>
    </section>
  );
}
