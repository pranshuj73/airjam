import { addToSong, cleanArrangement, moveSongEntry, patchSongEntry, playSong, removeFromSong, songBeats, stopSong } from '../arrange';
import { exportTrackWav } from '../export';
import { currentScene, toast, useStore } from '../store';

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

/** Arrange mode: the song order of scenes, each repeated a number of loops. */
export function Song() {
  const project = useStore((s) => s.project);
  const at = useStore((s) => s.ui.arrangeAt);
  const scene = currentScene(useStore((s) => s));
  const arr = cleanArrangement(project.arrangement, project.scenes);
  const name = (id: string) => project.scenes.find((s) => s.id === id)?.name ?? '?';
  const length = (songBeats(project) * 60) / project.bpm;

  return (
    <section className="panel song" data-panel="song">
      <h2>Song {arr.length > 0 && <small className="hint">{fmt(length)}</small>}</h2>
      {arr.length === 0 && <p className="hint">Line up scenes into a song. Each plays for its number of loops, then the next one starts on the bar line.</p>}
      <ol className="song-list">
        {arr.map((e, i) => (
          <li key={i} className={at?.index === i ? 'current' : ''}>
            <span className="song-name">{name(e.sceneId)}</span>
            <label title="Loops">×<input
              type="number" min={1} max={64} value={e.repeats} aria-label={`Loops of ${name(e.sceneId)}`}
              onChange={(ev) => patchSongEntry(i, { repeats: +ev.target.value })}
            /></label>
            {at?.index === i && <small className="hint">{at.pass + 1}/{e.repeats}</small>}
            <button onClick={() => moveSongEntry(i, -1)} disabled={i === 0} aria-label="Move up">↑</button>
            <button onClick={() => moveSongEntry(i, 1)} disabled={i === arr.length - 1} aria-label="Move down">↓</button>
            <button onClick={() => removeFromSong(i)} aria-label="Remove">✕</button>
          </li>
        ))}
      </ol>
      <div className="row">
        <button onClick={() => addToSong(scene.id)} title="Append the current scene to the song">+ {scene.name}</button>
        {at
          ? <button className="on" onClick={stopSong}>■ Stop song</button>
          : <button onClick={() => void playSong()} disabled={!arr.length}>▶ Play song</button>}
        <button
          onClick={() => { toast('Rendering song…'); exportTrackWav().catch((e) => toast(`Export failed: ${e.message}`)); }}
          disabled={!arr.length}
        >Export song WAV</button>
      </div>
    </section>
  );
}
