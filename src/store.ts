// App state: the project (autosaved), global prefs, and transient UI/live state.
import { useSyncExternalStore } from 'react';
import { get, set } from 'idb-keyval';
import { defaultKits, uid } from './kits';
import { migrateProject, NEW_PROJECT_KEY } from './harmony';
import type { FocusTarget, GridIndex, LiveParam, Prefs, Project, Scene } from './types';
import { DEFAULT_LIVE, type LiveValues } from './audio/engine';
import { DEFAULT_MIX } from './audio/fx';

export function newScene(name = 'Scene 1'): Scene {
  return { id: uid(), name, bars: 2, layers: [], redo: [] };
}

export function newProject(): Project {
  const kits = defaultKits();
  return {
    version: 1,
    name: 'Untitled jam',
    bpm: 100,
    metronome: true,
    mix: DEFAULT_MIX,
    key: NEW_PROJECT_KEY,
    kits,
    gridKits: [kits[0].id, kits[2].id],
    scenes: [newScene()],
    samples: [],
    chops: [],
  };
}

export const DEFAULT_PREFS: Prefs = { hints: true, oneHandMode: false, swapHands: false, gpu: true };

export type LitSource = number | 'live';

/** Panels that can own the keyboard (leader key + panel focus, ADR 0013). */
export type PanelId = 'timeline' | 'pad' | 'mix' | 'scenes' | 'song' | 'live' | 'vocals' | 'project';
/** The side panels, in tab order (the timeline lives under the grids). */
export const SIDE_PANELS: PanelId[] = ['pad', 'mix', 'scenes', 'song', 'live', 'vocals', 'project'];

/**
 * Keyboard mode. `play`: pads and transport keys. `leader`: Space was pressed and `seq` holds
 * the keys typed since (which-key popup). `panel`: `panel` owns the keyboard. `palette`: the
 * command palette's text box has it. Popups (`modal`) sit on top of any of these.
 */
export interface KeyboardState {
  mode: 'play' | 'leader' | 'panel' | 'palette';
  seq: string;
  /** the panel that owns the keyboard (panel mode, or the one to return to after leader/palette) */
  panel: PanelId | null;
}

export interface UiState {
  activeGrid: GridIndex;
  selectedPad: { grid: GridIndex; pad: number } | null;
  sceneId: string;
  queuedSceneId: string | null;
  playing: boolean;
  /** 'free': a scene's first layer played with no click; Enter closes it and sets BPM and bars */
  recording: 'off' | 'countin' | 'on' | 'free';
  /** the layer being recorded into (set from the start of the count-in) */
  recordingLayerId: string | null;
  beat: number; // position in beats within loop
  litPads: string[]; // `${grid}:${pad}`
  /** who lit each pad: layer index in the scene, or 'live' for a key press / the layer being recorded */
  litBy: Record<string, LitSource>;
  /** chord pads hinted as good next moves, after a chord-mode pad was played */
  hints: { grid: GridIndex; kitId: string; pads: number[] } | null;
  live: LiveValues;
  liveSelected: LiveParam | null;
  focus: FocusTarget;
  camera: 'off' | 'loading' | 'on' | 'error';
  cameraInfo: string;
  /** the popup that owns the keyboard, if any */
  modal: 'help' | 'chopEditor' | 'calibrate' | null;
  liveRecording: boolean;
  toast: string | null;
  /** arrange mode: the song step playing now, or null when not playing the arrangement */
  arrangeAt: { index: number; pass: number } | null;
  kb: KeyboardState;
  /** the timeline's selected layer (keeps it inside the visible window of rows) */
  selectedLayerId: string | null;
  /** the timeline's keyboard cursor, in beats from the loop start */
  tlCursor: number;
  /** the side panel on show (one at a time, so nothing scrolls) */
  sidePanel: PanelId;
}

export interface State {
  project: Project;
  prefs: Prefs;
  ui: UiState;
  loaded: boolean;
}

type Listener = () => void;

function createStore(init: State) {
  let state = init;
  const listeners = new Set<Listener>();
  return {
    get: () => state,
    set(fn: (s: State) => State) {
      state = fn(state);
      listeners.forEach((l) => l());
    },
    subscribe(l: Listener) { listeners.add(l); return () => listeners.delete(l); },
  };
}

const initialProject = newProject();
export const store = createStore({
  project: initialProject,
  prefs: DEFAULT_PREFS,
  loaded: false,
  ui: {
    activeGrid: 0, selectedPad: null, sceneId: initialProject.scenes[0].id, queuedSceneId: null,
    playing: false, recording: 'off', recordingLayerId: null, beat: 0, litPads: [], litBy: {}, hints: null, live: { ...DEFAULT_LIVE }, liveSelected: null,
    focus: { kind: 'master' }, camera: 'off', cameraInfo: '', modal: null, liveRecording: false, toast: null,
    arrangeAt: null,
    kb: { mode: 'play', seq: '', panel: null },
    selectedLayerId: null,
    tlCursor: 0,
    sidePanel: 'pad',
  },
});

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(store.subscribe, () => sel(store.get()));
}

export const updateProject = (fn: (p: Project) => Project) => store.set((s) => ({ ...s, project: fn(s.project) }));
export const updateUi = (patch: Partial<UiState> | ((u: UiState) => Partial<UiState>)) =>
  store.set((s) => ({ ...s, ui: { ...s.ui, ...(typeof patch === 'function' ? patch(s.ui) : patch) } }));
export const updatePrefs = (patch: Partial<Prefs>) => store.set((s) => ({ ...s, prefs: { ...s.prefs, ...patch } }));

export const currentScene = (s: State = store.get()) =>
  s.project.scenes.find((x) => x.id === s.ui.sceneId) ?? s.project.scenes[0];

export const updateScene = (id: string, fn: (sc: Scene) => Scene) =>
  updateProject((p) => ({ ...p, scenes: p.scenes.map((sc) => (sc.id === id ? fn(sc) : sc)) }));

export function toast(msg: string) {
  updateUi({ toast: msg });
  setTimeout(() => { if (store.get().ui.toast === msg) updateUi({ toast: null }); }, 2500);
}

// ---------- persistence (#9): one autosaved project in IndexedDB ----------

const PROJECT_KEY = 'airjam:project';
const PREFS_KEY = 'airjam:prefs';
export const sampleKey = (id: string) => `airjam:sample:${id}`;

export async function loadPersisted() {
  try {
    const [saved, prefs] = await Promise.all([get<Project>(PROJECT_KEY), get<Prefs>(PREFS_KEY)]);
    const project = saved && migrateProject(saved);
    store.set((s) => ({
      ...s,
      loaded: true,
      project: project ?? s.project,
      prefs: { ...DEFAULT_PREFS, ...(prefs ?? {}) },
      ui: { ...s.ui, sceneId: (project ?? s.project).scenes[0].id },
    }));
  } catch {
    store.set((s) => ({ ...s, loaded: true }));
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let lastProject: Project | null = null;
let lastPrefs: Prefs | null = null;
store.subscribe(() => {
  const s = store.get();
  if (!s.loaded || (s.project === lastProject && s.prefs === lastPrefs)) return;
  lastProject = s.project; lastPrefs = s.prefs;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    set(PROJECT_KEY, s.project).catch(() => toast('Autosave failed'));
    set(PREFS_KEY, s.prefs).catch(() => {});
  }, 400);
});
