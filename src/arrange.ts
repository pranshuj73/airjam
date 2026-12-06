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
/** Insert an entry at `at` (clamped; the end when past it). */
export const insertInSong = (at: number, sceneId: string, repeats = 2) =>
  setArr((a) => { const i = Math.max(0, Math.min(a.length, at)); return [...a.slice(0, i), { sceneId, repeats }, ...a.slice(i)]; });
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

/** The queue the song itself last set, to tell it apart from one you queue by hand. */
let songQueued: string | null = null;
/** A scene you queued by hand during the song: the song jumps there and carries on from it. */
let jumpTo: SongPos | null = null;

/** Queue (or clear) the scene for the loop after `pos`. */
function queueAfter(arr: ArrangementEntry[], pos: SongPos) {
  const n = nextPos(arr, pos);
  const want = n ? arr[n.index].sceneId : null;
  const s = store.get();
  songQueued = want && want !== s.ui.sceneId ? want : null;
  updateUi({ queuedSceneId: songQueued });
}

/**
 * Where the song continues when you queue `sceneId` by hand from `at`: the next entry for that
 * scene (searching forward, then from the top), or null if the scene isn't in the song.
 */
export function jumpTarget(arr: ArrangementEntry[], at: SongPos, sceneId: string): SongPos | null {
  for (let k = 1; k <= arr.length; k++) {
    const i = (at.index + k) % arr.length;
    if (arr[i].sceneId === sceneId) return { index: i, pass: 0 };
  }
  return null;
}

let stopTimer: ReturnType<typeof setTimeout> | undefined;

/** Start the arrangement from entry `from` (the top by default). */
export async function playSong(from = 0) {
  const s = store.get();
  const arr = cleanArrangement(s.project.arrangement, s.project.scenes);
  if (!arr.length) { toast('Add scenes to the song first'); return; }
  const index = Math.max(0, Math.min(arr.length - 1, from));
  if (s.ui.playing) stop();
  clearTimeout(stopTimer);
  updateUi({ sceneId: arr[index].sceneId, queuedSceneId: null });
  await play();
  // set after play(): while stopped, the watcher below clears arrange mode
  updateUi({ arrangeAt: { index, pass: 0 } });
  queueAfter(arr, { index, pass: 0 });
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
  const pos = jumpTo ?? nextPos(arr, at);
  jumpTo = null;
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
  if (!u.playing && u.arrangeAt) { clearTimeout(stopTimer); jumpTo = null; updateUi({ arrangeAt: null }); }
});

// Queuing a scene by hand (arrow keys, scene list) during the song is respected: the song jumps
// to that scene's next entry and continues from there. A scene that isn't in the song leaves
// arrange mode, and the looper takes over.
let lastQueued: string | null = null;
store.subscribe(() => {
  const s = store.get();
  const q = s.ui.queuedSceneId;
  if (q === lastQueued) return;
  lastQueued = q;
  const at = s.ui.arrangeAt;
  if (!at || !q || q === songQueued) return;
  const arr = cleanArrangement(s.project.arrangement, s.project.scenes);
  jumpTo = jumpTarget(arr, at, q);
  if (jumpTo) clearTimeout(stopTimer); // a jump near the end keeps the song going
  if (!jumpTo) { clearTimeout(stopTimer); updateUi({ arrangeAt: null }); toast('Left song mode: that scene isn\'t in the song'); }
});
