// Arrange mode: play the scenes in song order, each for its number of loops, then stop.
// Rides on the looper's own scene queue: at every loop boundary we queue the scene the
// following loop should play, and the scheduler launches it on the bar line.
import { getEngine, loopListeners, play, stop } from './controller';
import { store, toast, updateProject, updateUi } from './store';
import type { ArrangementEntry, Project, Scene } from './types';

export interface SongPos { index: number; pass: number }

/** Entries that still point at a scene, with repeats clamped to 1..64. */
export function cleanArrangement(arr: ArrangementEntry[] | undefined, scenes: Scene[]): ArrangementEntry[] {
  const ids = new Set(scenes.map((s) => s.id));
  return (arr ?? [])
    .filter((e) => ids.has(e.sceneId))
    .map((e) => ({ ...e, repeats: Math.min(64, Math.max(1, Math.round(e.repeats) || 1)) }));
}

/** The loop after `pos`, or null when the song is over. */
export function nextPos(arr: ArrangementEntry[], pos: SongPos): SongPos | null {
  const e = arr[pos.index];
  if (e && pos.pass + 1 < e.repeats) return { index: pos.index, pass: pos.pass + 1 };
  return pos.index + 1 < arr.length ? { index: pos.index + 1, pass: 0 } : null;
}

/** Scenes in song order with their loop counts, for offline rendering. */
export function songScenes(p: Project): { scenes: Scene[]; repeats: number[] } {
  const arr = cleanArrangement(p.arrangement, p.scenes);
  return { scenes: arr.map((e) => p.scenes.find((s) => s.id === e.sceneId)!), repeats: arr.map((e) => e.repeats) };
}

/** Total song length in beats. */
export const songBeats = (p: Project) => {
  const { scenes, repeats } = songScenes(p);
  return scenes.reduce((t, s, i) => t + s.bars * 4 * repeats[i], 0);
};

// ---------- editing ----------

const setArr = (fn: (arr: ArrangementEntry[]) => ArrangementEntry[]) =>
  updateProject((p) => ({ ...p, arrangement: fn(cleanArrangement(p.arrangement, p.scenes)) }));

export const addToSong = (sceneId: string, repeats = 2) => setArr((a) => [...a, { sceneId, repeats }]);
export const removeFromSong = (i: number) => setArr((a) => a.filter((_, j) => j !== i));
export const patchSongEntry = (i: number, patch: Partial<ArrangementEntry>) => setArr((a) => a.map((e, j) => (j === i ? { ...e, ...patch } : e)));
export function moveSongEntry(i: number, dir: -1 | 1) {
  setArr((a) => {
    const j = i + dir;
    if (j < 0 || j >= a.length) return a;
    const b = [...a];
    [b[i], b[j]] = [b[j], b[i]];
    return b;
  });
}

// ---------- playback ----------

/** Queue (or clear) the scene for the loop after `pos`. */
function queueAfter(arr: ArrangementEntry[], pos: SongPos) {
  const n = nextPos(arr, pos);
  const want = n ? arr[n.index].sceneId : null;
  const s = store.get();
  updateUi({ queuedSceneId: want && want !== s.ui.sceneId ? want : null });
}

let stopTimer: ReturnType<typeof setTimeout> | undefined;

/** Start the arrangement from the top. */
export async function playSong() {
  const s = store.get();
  const arr = cleanArrangement(s.project.arrangement, s.project.scenes);
  if (!arr.length) { toast('Add scenes to the song first'); return; }
  if (s.ui.playing) stop();
  clearTimeout(stopTimer);
  updateUi({ sceneId: arr[0].sceneId, queuedSceneId: null });
  await play();
  // set after play(): while stopped, the watcher below clears arrange mode
  updateUi({ arrangeAt: { index: 0, pass: 0 } });
  queueAfter(arr, { index: 0, pass: 0 });
}

export function stopSong() {
  clearTimeout(stopTimer);
  if (store.get().ui.arrangeAt) updateUi({ arrangeAt: null });
  stop();
}

loopListeners.add((cycleStart) => {
  const s = store.get();
  const at = s.ui.arrangeAt;
  if (!at) return;
  const arr = cleanArrangement(s.project.arrangement, s.project.scenes);
  const pos = nextPos(arr, at);
  if (!pos) {
    // the song is over: stop on the bar line that just got scheduled
    const wait = Math.max(0, cycleStart - getEngine().ctx.currentTime);
    clearTimeout(stopTimer);
    stopTimer = setTimeout(() => { if (store.get().ui.arrangeAt) stopSong(); }, wait * 1000);
    return;
  }
  updateUi({ arrangeAt: pos });
  queueAfter(arr, pos);
});

// Leaving playback (Space, stop button) leaves arrange mode too.
store.subscribe(() => {
  const u = store.get().ui;
  if (!u.playing && u.arrangeAt) { clearTimeout(stopTimer); updateUi({ arrangeAt: null }); }
});
