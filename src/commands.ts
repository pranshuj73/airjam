// The command registry: every app action, with its leader sequence (Space, then these keys) and
// its direct key in PLAY mode, if any. The which-key popup, the command palette and the help
// popup all render from this list, so a command added here shows up everywhere (ADR 0013).
import { DEFAULT_SIDECHAIN } from './audio/engine';
import { addToSong, playSong, stopSong } from './arrange';
import {
  cycleBank, cycleFocus, cycleLiveParam, launchScene, queueScene, redoLayer, setBpm, setSidechain, startAudio, switchGrid,
  tapTempo, toggleArp, togglePlay, toggleRecord, undoLayer,
} from './controller';
import { exportBundle, exportSceneWav, exportStems, exportTrackWav, readBundle } from './export';
import { GROOVES, insertGroove } from './grooves';
import { projectKey, TONICS } from './harmony';
import { uid } from './kits';
import { resampleScene } from './resample';
import { closeMic, learnRoomTone, openMic, recordLayerTake, stopLayerTake, toggleSampleTake, vocalState } from './vocals';
import {
  currentScene, newProject, newScene, type PanelId, SIDE_PANELS, store, toast, updatePrefs, updateProject, updateUi,
} from './store';
import { Mode } from 'tonal';

export interface Command {
  id: string;
  title: string;
  /** which-key / help section */
  group: string;
  /** keys typed after the leader (Space), e.g. 't' or 'xs' */
  leader?: string;
  /** its direct key in PLAY mode, for help (display label) */
  key?: string;
  run(): void;
  enabled?(): boolean;
}

/** Titles of leader prefixes that lead to more keys (shown in the which-key popup). */
export const LEADER_GROUPS: Record<string, string> = {
  r: 'record', x: 'export audio', f: 'file', n: 'new', a: 'song (arrange)', k: 'key & harmony', b: 'banks & grids', v: 'gestures',
};

export const PANEL_TITLES: Record<PanelId, string> = {
  timeline: 'Timeline', pad: 'Pad & kit', mix: 'Mix', scenes: 'Scenes', song: 'Song', live: 'Live', vocals: 'Vocals', project: 'Project',
};
export const PANEL_LEADER: Record<PanelId, string> = { timeline: 't', pad: 'p', mix: 'm', scenes: 's', song: 'g', live: 'l', vocals: 'i', project: 'o' };

/** Give a panel the keyboard (and show it, for a side panel). */
export function focusPanel(panel: PanelId) {
  updateUi((u) => ({
    kb: { mode: 'panel', seq: '', panel },
    ...(SIDE_PANELS.includes(panel) && { sidePanel: panel }),
    ...(u.modal && u.modal !== 'calibrate' && { modal: null }),
  }));
}

/** Back to PLAY: pads and transport keys. */
export const toPlay = () => updateUi({ kb: { mode: 'play', seq: '', panel: null } });

// ---------- project files ----------

export function newProjectCmd() {
  if (!confirm('Start a new project? The current one is replaced. Export it first if you want to keep it.')) return;
  const p = newProject();
  store.set((s) => ({ ...s, project: p, ui: { ...s.ui, sceneId: p.scenes[0].id, queuedSceneId: null, selectedPad: null } }));
}

export async function openBundle(f: File) {
  const choice = confirm('Opening this file replaces your current project.\n\nPress OK to export your current project first, or Cancel to replace it without saving.');
  if (choice) await exportBundle();
  else if (!confirm('Replace the current project without exporting it?')) return;
  try {
    const p = await readBundle(f);
    store.set((s) => ({ ...s, project: p, ui: { ...s.ui, sceneId: p.scenes[0].id, queuedSceneId: null, selectedPad: null } }));
    await startAudio();
    toast(`Opened ${p.name}`);
  } catch (err) { toast(`Could not open: ${(err as Error).message}`); }
}

function pickBundle() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.airjam,application/zip';
  input.onchange = () => { const f = input.files?.[0]; if (f) void openBundle(f); };
  input.click();
}

const render = (f: () => Promise<void>, label: string) => { toast(`Rendering ${label}…`); f().catch((e) => toast(`Export failed: ${e.message}`)); };

// ---------- scenes ----------

export function addScene() {
  const s = store.get();
  const sc = newScene(`Scene ${s.project.scenes.length + 1}`);
  updateProject((p) => ({ ...p, scenes: [...p.scenes, sc] }));
  if (!s.ui.playing) updateUi({ sceneId: sc.id });
  else launchScene(sc.id);
}

export function duplicateScene(id?: string) {
  const scene = (id && store.get().project.scenes.find((s) => s.id === id)) || currentScene();
  const sc = { ...scene, id: uid(), name: `${scene.name} copy`, layers: scene.layers.map((l) => ({ ...l, id: uid() })), redo: [] };
  updateProject((p) => ({ ...p, scenes: [...p.scenes, sc] }));
}

// ---------- settings ----------

const REPEAT_RATES = [2, 3, 4];
const REPEAT_NAMES: Record<number, string> = { 2: '1/8', 3: '1/8 triplets', 4: '1/16' };
function cycleRepeat() {
  const cur = store.get().prefs.repeatRate ?? 4;
  const next = REPEAT_RATES[(REPEAT_RATES.indexOf(cur) + 1) % REPEAT_RATES.length];
  updatePrefs({ repeatRate: next });
  toast(`Note repeat: ${REPEAT_NAMES[next]}`);
}

const SCALES = Mode.names().filter((m) => m !== 'locrian');
function stepKey(part: 'tonic' | 'scale', dir: 1 | -1) {
  updateProject((p) => {
    const k = projectKey(p);
    const list = part === 'tonic' ? TONICS : SCALES;
    const i = list.indexOf(k[part]);
    return { ...p, key: { ...k, [part]: list[(i + dir + list.length) % list.length] } };
  });
  const k = projectKey(store.get().project);
  toast(`Key: ${k.tonic} ${k.scale}`);
}

const flip = (label: string, get: () => boolean, set: (v: boolean) => void) => () => {
  const v = !get(); set(v); toast(`${label} ${v ? 'on' : 'off'}`);
};

// ---------- the registry ----------

const panelCmd = (panel: PanelId): Command => ({
  id: `panel.${panel}`, title: `${PANEL_TITLES[panel]} panel`, group: 'panels', leader: PANEL_LEADER[panel], run: () => focusPanel(panel),
});

const hasLayers = () => currentScene().layers.length > 0;

export const COMMANDS: Command[] = [
  // transport
  { id: 'play', title: 'Play / stop', group: 'transport', leader: ' ', key: '`', run: () => void togglePlay() },
  { id: 'record', title: 'Record a layer / stop recording', group: 'record', leader: 'rr', key: 'Enter', run: () => void toggleRecord() },
  { id: 'overdub', title: 'Overdub the selected layer / stop', group: 'record', leader: 'ro', key: 'Shift+Enter', run: () => void toggleRecord(true) },
  { id: 'free', title: 'Free first loop (no click) on/off', group: 'record', leader: 'rf', run: flip('Free first loop', () => !!store.get().prefs.freeLoop, (v) => updatePrefs({ freeLoop: v })) },
  { id: 'click', title: 'Metronome click on/off', group: 'record', leader: 'rc', run: flip('Click', () => store.get().project.metronome, (v) => updateProject((p) => ({ ...p, metronome: v }))) },
  { id: 'tap', title: 'Tap tempo', group: 'record', leader: 'rt', key: 'B', run: tapTempo },
  { id: 'bpm.up', title: 'Tempo +1 BPM', group: 'record', leader: 'r=', run: () => setBpm(store.get().project.bpm + 1) },
  { id: 'bpm.down', title: 'Tempo −1 BPM', group: 'record', leader: 'r-', run: () => setBpm(store.get().project.bpm - 1) },
  { id: 'repeat', title: 'Cycle note-repeat rate', group: 'record', leader: 'rp', run: cycleRepeat },
  { id: 'calibrate', title: 'Calibrate timing', group: 'record', leader: 'rk', run: () => updateUi({ modal: 'calibrate' }) },
  { id: 'undo', title: 'Undo last layer', group: 'record', leader: 'ru', key: 'Backspace', run: undoLayer },
  { id: 'redo', title: 'Redo layer', group: 'record', leader: 'ry', run: redoLayer },
  // vocals
  { id: 'vocal.layer', title: 'Record a vocal layer / stop', group: 'record', leader: 'rv', run: () => void (vocalState().layerRec ? stopLayerTake() : recordLayerTake()) },
  { id: 'vocal.sample', title: 'Record a vocal take to chop / stop', group: 'record', leader: 'rs', run: () => void toggleSampleTake() },
  { id: 'vocal.mic', title: 'Mic on/off', group: 'record', leader: 'rm', run: () => void (vocalState().status === 'open' ? closeMic() : openMic()) },
  { id: 'vocal.room', title: 'Learn room tone (2 s of silence)', group: 'record', leader: 'rn', run: () => void learnRoomTone() },
  // panels
  ...(['timeline', 'pad', 'mix', 'scenes', 'song', 'live', 'vocals', 'project'] as PanelId[]).map(panelCmd),
  { id: 'chop', title: 'Import & chop audio', group: 'panels', leader: 'c', run: () => updateUi({ modal: 'chopEditor', kb: { mode: 'play', seq: '', panel: null } }) },
  { id: 'palette', title: 'Command palette', group: 'panels', leader: ':', run: () => updateUi((u) => ({ kb: { mode: 'palette', seq: '', panel: u.kb.panel } })) },
  { id: 'help', title: 'Keyboard help', group: 'panels', leader: '?', key: 'F1', run: () => updateUi({ modal: 'help' }) },
  // scenes
  { id: 'scene.next', title: 'Queue next scene', group: 'scenes', leader: ']', run: () => queueScene(1) },
  { id: 'scene.prev', title: 'Queue previous scene', group: 'scenes', leader: '[', run: () => queueScene(-1) },
  { id: 'scene.new', title: 'New scene', group: 'new', leader: 'ns', run: addScene },
  { id: 'scene.dup', title: 'Duplicate scene', group: 'new', leader: 'nd', run: () => duplicateScene() },
  ...GROOVES.map((g, i): Command => ({
    id: `groove.${g.id}`, title: `Starter groove: ${g.name}`, group: 'new', leader: `n${i + 1}`, run: () => insertGroove(g.id),
  })),
  // banks & grids
  { id: 'grid.switch', title: 'Switch active grid', group: 'banks & grids', leader: 'bg', key: 'Tab / ← →', run: switchGrid },
  { id: 'bank.next', title: 'Next bank on active grid', group: 'banks & grids', leader: 'bn', key: '= / ↓', run: () => cycleBank(1) },
  { id: 'bank.prev', title: 'Previous bank on active grid', group: 'banks & grids', leader: 'bp', key: '- / ↑', run: () => cycleBank(-1) },
  // key & harmony
  { id: 'arp', title: 'Arpeggiator on/off (active grid)', group: 'key & harmony', leader: 'ka', key: 'N', run: () => toggleArp() },
  { id: 'hints', title: 'Chord hints on/off', group: 'key & harmony', leader: 'kh', run: flip('Chord hints', () => store.get().prefs.hints, (v) => updatePrefs({ hints: v })) },
  { id: 'key.next', title: 'Key: next tonic', group: 'key & harmony', leader: 'kt', run: () => stepKey('tonic', 1) },
  { id: 'key.prev', title: 'Key: previous tonic', group: 'key & harmony', leader: 'kT', run: () => stepKey('tonic', -1) },
  { id: 'scale.next', title: 'Key: next scale', group: 'key & harmony', leader: 'ks', run: () => stepKey('scale', 1) },
  { id: 'scale.prev', title: 'Key: previous scale', group: 'key & harmony', leader: 'kS', run: () => stepKey('scale', -1) },
  {
    id: 'sidechain', title: 'Sidechain depth: cycle off / light / heavy', group: 'key & harmony', leader: 'kd',
    run: () => {
      const cur = store.get().project.sidechain ?? DEFAULT_SIDECHAIN;
      const next = cur < 0.2 ? 0.4 : cur < 0.6 ? 0.8 : 0;
      setSidechain(next); toast(`Sidechain ${Math.round(next * 100)}%`);
    },
  },
  // song
  { id: 'song.play', title: 'Play song from the top', group: 'song (arrange)', leader: 'ap', run: () => void playSong() },
  { id: 'song.stop', title: 'Stop song', group: 'song (arrange)', leader: 'as', run: stopSong, enabled: () => !!store.get().ui.arrangeAt },
  { id: 'song.add', title: 'Add current scene to the song', group: 'song (arrange)', leader: 'aa', run: () => { addToSong(currentScene().id); toast(`Added ${currentScene().name} to the song`); } },
  // export
  { id: 'export.track', title: 'Export track / song (WAV)', group: 'export audio', leader: 'xt', run: () => render(exportTrackWav, 'track') },
  { id: 'export.scene', title: 'Export scene (WAV)', group: 'export audio', leader: 'xs', run: () => render(() => exportSceneWav(currentScene().id), 'scene'), enabled: hasLayers },
  { id: 'export.stems', title: 'Export stems', group: 'export audio', leader: 'xm', run: () => render(() => exportStems(currentScene().id), 'stems'), enabled: hasLayers },
  { id: 'resample', title: 'Resample scene → chop', group: 'export audio', leader: 'xr', run: () => { resampleScene(currentScene().id).catch((e) => toast(`Resample failed: ${e.message}`)); }, enabled: hasLayers },
  // file
  { id: 'file.save', title: 'Export project (.airjam)', group: 'file', leader: 'fs', run: () => void exportBundle() },
  { id: 'file.open', title: 'Open project (.airjam)…', group: 'file', leader: 'fo', run: pickBundle },
  { id: 'file.new', title: 'New project', group: 'file', leader: 'fn', run: newProjectCmd },
  // gestures
  { id: 'gesture.focus', title: 'Cycle gesture focus (master → grid → layers)', group: 'gestures', leader: 'vf', key: 'G', run: cycleFocus },
  { id: 'gesture.prev', title: 'Previous live parameter', group: 'gestures', leader: 'vp', key: 'T', run: () => cycleLiveParam(-1) },
  { id: 'gesture.next', title: 'Next live parameter', group: 'gestures', leader: 'vn', key: 'Y', run: () => cycleLiveParam(1) },
];

export const isEnabled = (c: Command) => !c.enabled || c.enabled();

/** Commands whose leader sequence starts with `seq` (all of them for ''). */
export const leaderMatches = (seq: string) => COMMANDS.filter((c) => c.leader !== undefined && c.leader.startsWith(seq));

/**
 * The which-key choices after `seq`: one entry per next key, either a command (the sequence
 * ends there) or a group (more keys follow).
 */
export function whichKey(seq: string): { key: string; title: string; command?: Command }[] {
  const out = new Map<string, { key: string; title: string; command?: Command }>();
  for (const c of leaderMatches(seq)) {
    const key = c.leader![seq.length];
    if (key === undefined) continue;
    if (c.leader!.length === seq.length + 1) out.set(key, { key, title: c.title, command: c });
    else if (!out.has(key)) out.set(key, { key, title: `+${LEADER_GROUPS[seq + key] ?? 'more'}` });
  }
  return [...out.values()];
}

/** Display label for a key in a sequence. */
export const keyLabel = (k: string) => (k === ' ' ? 'Space' : k);

/**
 * Fuzzy match for the palette: every query character in order. Lower scores are better
 * (consecutive runs and word starts are rewarded); null means no match.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.toLowerCase().replace(/\s+/g, '');
  const t = text.toLowerCase();
  if (!q) return 0;
  let score = 0, ti = 0, last = -2;
  for (const ch of q) {
    const i = t.indexOf(ch, ti);
    if (i < 0) return null;
    score += i === last + 1 ? 0 : i === 0 || /[\s/:(·—-]/.test(t[i - 1]) ? 1 : 3 + (i - ti);
    last = i; ti = i + 1;
  }
  return score;
}

export function searchCommands(query: string): Command[] {
  return COMMANDS
    .map((c) => ({ c, s: fuzzyScore(query, `${c.title} ${c.group}`) }))
    .filter((x): x is { c: Command; s: number } => x.s !== null)
    .sort((a, b) => a.s - b.s)
    .map((x) => x.c);
}
