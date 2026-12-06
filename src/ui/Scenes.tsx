// Scenes panel: a windowed list of scenes with a keyboard cursor (j/k), plus scene tools.
import { useEffect, useRef, useState } from 'react';
import { addScene, duplicateScene } from '../commands';
import { launchScene } from '../controller';
import { exportSceneWav, exportStems } from '../export';
import { GROOVES, insertGroove } from '../grooves';
import { resampleScene } from '../resample';
import { store, toast, updateProject, updateScene, updateUi, useStore } from '../store';
import type { Bars, Scene } from '../types';
import { clampIndex, confirmPress, listWindow, useRowsFit } from './listNav';
import { usePanelKeys, type Binding } from './panelKeys';
import './lists.css';

const ROW_PX = 30;
const confirmDelete = confirmPress();

function deleteScene(id: string) {
  const { project, ui } = store.get();
  if (project.scenes.length <= 1) return toast('A project keeps at least one scene');
  updateProject((p) => ({ ...p, scenes: p.scenes.filter((s) => s.id !== id) }));
  if (ui.sceneId === id) updateUi({ sceneId: project.scenes.find((s) => s.id !== id)!.id });
  if (ui.queuedSceneId === id) updateUi({ queuedSceneId: null });
}

const run = (f: () => Promise<void>, label: string) => { toast(`Rendering ${label}…`); f().catch((e) => toast(`Failed: ${e.message}`)); };
const resample = (id: string) => resampleScene(id).catch((e) => toast(`Resample failed: ${e.message}`));
const bars = (b: number) => `${b} bar${b > 1 ? 's' : ''}`;

function setBars(sc: Scene, b: Bars) {
  if (sc.layers.length) return toast('Layers in a scene share one length: set it before the first layer');
  updateScene(sc.id, (s) => ({ ...s, bars: b }));
}

export function Scenes() {
  const scenes = useStore((s) => s.project.scenes);
  const sceneId = useStore((s) => s.ui.sceneId);
  const queued = useStore((s) => s.ui.queuedSceneId);
  const playing = useStore((s) => s.ui.playing);

  // the cursor follows the current scene until you move it
  const [cursor, setCursor] = useState(() => Math.max(0, scenes.findIndex((s) => s.id === sceneId)));
  useEffect(() => { setCursor(Math.max(0, scenes.findIndex((s) => s.id === sceneId))); }, [sceneId]); // eslint-disable-line react-hooks/exhaustive-deps
  const c = clampIndex(cursor, scenes.length);
  const at = scenes[c];

  const [renaming, setRenaming] = useState<string | null>(null);
  const [picking, setPicking] = useState<number | null>(null); // starter-groove picker cursor

  const list = useRef<HTMLDivElement>(null);
  const fit = useRowsFit(list, ROW_PX);
  const win = listWindow(scenes.length, picking === null ? fit : Math.max(1, fit - GROOVES.length - 1), c);

  const move = (d: number) => setCursor((i) => clampIndex(i + d, store.get().project.scenes.length));

  usePanelKeys('scenes', (): Binding[] => {
    if (picking !== null) {
      return [
        { key: 'j', label: 'next groove', group: 'groove', run: () => setPicking((i) => clampIndex((i ?? 0) + 1, GROOVES.length)), repeat: true },
        { key: 'k', label: 'previous groove', group: 'groove', run: () => setPicking((i) => clampIndex((i ?? 0) - 1, GROOVES.length)), repeat: true },
        { key: 'ArrowDown', label: 'next groove', group: 'groove', run: () => setPicking((i) => clampIndex((i ?? 0) + 1, GROOVES.length)), repeat: true },
        { key: 'ArrowUp', label: 'previous groove', group: 'groove', run: () => setPicking((i) => clampIndex((i ?? 0) - 1, GROOVES.length)), repeat: true },
        { key: 'Enter', label: 'insert groove', group: 'groove', run: () => { insertGroove(GROOVES[picking].id); setPicking(null); } },
        { key: 'n', label: 'cancel', group: 'groove', run: () => setPicking(null) },
        { key: 'q', label: 'cancel', group: 'groove', run: () => setPicking(null) },
      ];
    }
    if (!at) return [];
    return [
      { key: 'j', label: 'down', group: 'move', run: () => move(1), repeat: true },
      { key: 'k', label: 'up', group: 'move', run: () => move(-1), repeat: true },
      { key: 'ArrowDown', label: 'down', group: 'move', run: () => move(1), repeat: true },
      { key: 'ArrowUp', label: 'up', group: 'move', run: () => move(-1), repeat: true },
      { key: 'g', label: 'first', group: 'move', run: () => setCursor(0) },
      { key: 'G', label: 'last', group: 'move', run: () => setCursor(scenes.length - 1) },
      { key: 'Enter', label: playing ? 'queue' : 'select', group: 'scene', run: () => launchScene(at.id) },
      { key: 'a', label: 'add', group: 'scene', run: () => { addScene(); setCursor(scenes.length); } },
      { key: 'D', label: 'duplicate', group: 'scene', run: () => { duplicateScene(at.id); setCursor(scenes.length); } },
      { key: 'r', label: 'rename', group: 'scene', run: () => setRenaming(at.id) },
      { key: 'x', label: 'delete (x x)', group: 'scene', run: () => { if (confirmDelete('x')) deleteScene(at.id); else if (scenes.length > 1) toast(`Press x again to delete ${at.name}`); } },
      { key: '1', label: '1 bar', group: 'length', run: () => setBars(at, 1) },
      { key: '2', label: '2 bars', group: 'length', run: () => setBars(at, 2) },
      { key: '4', label: '4 bars', group: 'length', run: () => setBars(at, 4) },
      { key: '8', label: '8 bars', group: 'length', run: () => setBars(at, 8) },
      { key: 'n', label: 'starter groove', group: 'make', run: () => setPicking(0) },
      { key: 'R', label: 'resample', group: 'make', run: () => { if (at.layers.length) void resample(at.id); } },
      { key: 'e', label: 'export WAV', group: 'make', run: () => { if (at.layers.length) run(() => exportSceneWav(at.id), 'scene'); } },
      { key: 'E', label: 'export stems', group: 'make', run: () => { if (at.layers.length) run(() => exportStems(at.id), 'stems'); } },
    ];
  });

  return (
    <section className="panel scenes" data-panel="scenes">
      <h2>Scenes <small className="hint">{scenes.length}</small></h2>
      <div className="kb-list" ref={list}>
        {win.hiddenAbove > 0 && <span className="kb-more">↑ {win.hiddenAbove} more</span>}
        {scenes.slice(win.start, win.end).map((sc, k) => {
          const i = win.start + k;
          return (
            <div
              key={sc.id}
              className={`kb-row ${i === c ? 'cursor' : ''} ${sc.id === sceneId ? 'current' : ''} ${sc.id === queued ? 'queued' : ''}`}
              onClick={() => { setCursor(i); if (renaming !== sc.id) launchScene(sc.id); }}
              title={playing ? 'Queue: launches at the end of the current loop' : 'Select'}
            >
              {renaming === sc.id
                ? <input
                    className="grow" autoFocus defaultValue={sc.name} aria-label="Scene name"
                    onBlur={(e) => { const v = e.target.value.trim(); if (v) updateScene(sc.id, (s) => ({ ...s, name: v })); setRenaming(null); }}
                    onKeyDown={(e) => { if (e.key === 'Escape') { e.currentTarget.value = sc.name; } }}
                  />
                : <span className="grow">{sc.name}</span>}
              <small>{bars(sc.bars)} · {sc.layers.length}L</small>
              {sc.id === queued && <small>queued</small>}
            </div>
          );
        })}
        {win.hiddenBelow > 0 && <span className="kb-more">↓ {win.hiddenBelow} more</span>}
        {picking !== null && (
          <div className="kb-picker" aria-label="Starter grooves">
            <small className="hint">Starter groove · j/k · ⏎ insert · n cancel</small>
            {GROOVES.map((g, i) => (
              <div key={g.id} className={`kb-row ${i === picking ? 'cursor' : ''}`} onClick={() => { insertGroove(g.id); setPicking(null); }}>
                <span className="grow">{g.name}</span><small>{bars(g.bars)} · {g.bpm} BPM</small>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="row">
        <button onClick={() => addScene()} title="a">+ Scene</button>
        <button onClick={() => at && duplicateScene(at.id)} title="D">Duplicate</button>
        <button onClick={() => setPicking(picking === null ? 0 : null)} title="n">Groove…</button>
        <button onClick={() => at && void resample(at.id)} disabled={!at?.layers.length} title="R: bounce one loop to a sample and chop it">Resample</button>
        <button onClick={() => at && run(() => exportSceneWav(at.id), 'scene')} disabled={!at?.layers.length} title="e">WAV</button>
        <button onClick={() => at && run(() => exportStems(at.id), 'stems')} disabled={!at?.layers.length} title="E">Stems</button>
      </div>
    </section>
  );
}
