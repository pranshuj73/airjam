// Song panel (arrange mode): the song order of scenes, each repeated a number of loops.
// Keyboard: a windowed list with a cursor (j/k), entries moved with J/K.
import { useRef, useState } from 'react';
import { cleanArrangement, insertInSong, moveSongEntry, patchSongEntry, playSong, removeFromSong, songBeats, stopSong } from '../arrange';
import { exportTrackWav } from '../export';
import { currentScene, store, toast, useStore } from '../store';
import { clampIndex, listWindow, useRowsFit } from './listNav';
import { usePanelKeys, type Binding } from './panelKeys';
import './lists.css';

const ROW_PX = 30;
const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
const songLen = () => { const p = store.get().project; return cleanArrangement(p.arrangement, p.scenes).length; };
const exportSong = () => { toast('Rendering song…'); exportTrackWav().catch((e) => toast(`Export failed: ${e.message}`)); };

export function Song() {
  const project = useStore((s) => s.project);
  const at = useStore((s) => s.ui.arrangeAt);
  const scene = currentScene(useStore((s) => s));
  const arr = cleanArrangement(project.arrangement, project.scenes);
  const name = (id: string) => project.scenes.find((s) => s.id === id)?.name ?? '?';
  const length = (songBeats(project) * 60) / project.bpm;

  const [cursor, setCursor] = useState(0);
  const c = clampIndex(cursor, arr.length);
  const list = useRef<HTMLOListElement>(null);
  const win = listWindow(arr.length, useRowsFit(list, ROW_PX), c);

  const move = (d: number) => setCursor((i) => clampIndex(i + d, songLen()));
  const repeats = (d: number) => { const e = arr[c]; if (e) patchSongEntry(c, { repeats: e.repeats + d }); };
  const shift = (d: -1 | 1) => { if (c + d < 0 || c + d >= arr.length) return; moveSongEntry(c, d); setCursor(c + d); };
  const add = () => { const i = arr.length ? c + 1 : 0; insertInSong(i, scene.id); setCursor(i); };

  usePanelKeys('song', (): Binding[] => [
    { key: 'j', label: 'down', group: 'move', run: () => move(1), repeat: true },
    { key: 'k', label: 'up', group: 'move', run: () => move(-1), repeat: true },
    { key: 'ArrowDown', label: 'down', group: 'move', run: () => move(1), repeat: true },
    { key: 'ArrowUp', label: 'up', group: 'move', run: () => move(-1), repeat: true },
    { key: 'g', label: 'first', group: 'move', run: () => setCursor(0) },
    { key: 'G', label: 'last', group: 'move', run: () => setCursor(arr.length - 1) },
    { key: 'J', label: 'move entry down', group: 'edit', run: () => shift(1), repeat: true },
    { key: 'K', label: 'move entry up', group: 'edit', run: () => shift(-1), repeat: true },
    { key: 'a', label: `add ${scene.name}`, group: 'edit', run: add },
    { key: 'x', label: 'remove', group: 'edit', run: () => { if (arr[c]) removeFromSong(c); } },
    { key: '+', label: 'more loops', group: 'edit', run: () => repeats(1), repeat: true },
    { key: '=', label: 'more loops', group: 'edit', run: () => repeats(1), repeat: true },
    { key: '-', label: 'fewer loops', group: 'edit', run: () => repeats(-1), repeat: true },
    { key: 'Enter', label: 'play from here', group: 'play', run: () => void playSong(c) },
    { key: 's', label: 'stop song', group: 'play', run: stopSong },
    { key: 'e', label: 'export song', group: 'play', run: () => { if (arr.length) exportSong(); } },
  ]);

  return (
    <section className="panel song" data-panel="song">
      <h2>Song {arr.length > 0 && <small className="hint">{fmt(length)}</small>}</h2>
      {arr.length === 0 && <p className="hint">Line up scenes into a song: press a to add the current scene. Each plays for its loops, then the next starts on the bar line.</p>}
      <ol className="kb-list song-list" ref={list}>
        {win.hiddenAbove > 0 && <li className="kb-more">↑ {win.hiddenAbove} more</li>}
        {arr.slice(win.start, win.end).map((e, k) => {
          const i = win.start + k;
          return (
            <li key={i} className={`kb-row ${i === c ? 'cursor' : ''} ${at?.index === i ? 'current' : ''}`} onClick={() => setCursor(i)}>
              <small>{i + 1}</small>
              <span className="grow">{name(e.sceneId)}</span>
              <label title="Loops">×<input
                type="number" min={1} max={64} value={e.repeats} aria-label={`Loops of ${name(e.sceneId)}`}
                onChange={(ev) => patchSongEntry(i, { repeats: +ev.target.value })}
              /></label>
              {at?.index === i && <small>{at.pass + 1}/{e.repeats}</small>}
              <button onClick={() => moveSongEntry(i, -1)} disabled={i === 0} aria-label="Move up" title="K">↑</button>
              <button onClick={() => moveSongEntry(i, 1)} disabled={i === arr.length - 1} aria-label="Move down" title="J">↓</button>
              <button onClick={() => removeFromSong(i)} aria-label="Remove" title="x">✕</button>
            </li>
          );
        })}
        {win.hiddenBelow > 0 && <li className="kb-more">↓ {win.hiddenBelow} more</li>}
      </ol>
      <div className="row">
        <button onClick={add} title="a: add the current scene after the cursor">+ {scene.name}</button>
        {at
          ? <button className="on" onClick={stopSong} title="s">■ Stop song</button>
          : <button onClick={() => void playSong(c)} disabled={!arr.length} title="Enter: play from the cursor">▶ Play song</button>}
        <button onClick={exportSong} disabled={!arr.length} title="e">Export song WAV</button>
      </div>
    </section>
  );
}
