import { DEFAULT_SIDECHAIN } from '../audio/engine';
import { useEffect, useRef, useState } from 'react';
import {
  cycleBank, cycleFocus, toggleArp, cycleLiveParam, engineIfStarted, padDown, padUp, queueScene, setBpm, setRepeatHeld, tapTempo, setSidechain, startAudio, switchGrid, toggleRecord, togglePlay, undoLayer,
} from '../controller';
import { exportBundle, exportTrackWav, readBundle } from '../export';
import { CONTROL_KEYS, CONTROL_LABELS, GRID_LABELS, padForCode } from '../keymap';
import { newProject, store, toast, updatePrefs, updateProject, updateUi, useStore } from '../store';
import { CalibrateModal } from './Calibrate';
import { ChopEditor } from './ChopEditor';
import { Grid } from './Grid';
import { Inspector } from './Inspector';
import { KeyPicker } from './KeyPicker';
import { Live } from './Live';
import { Mixer } from './Mixer';
import { Scenes } from './Scenes';
import { Song } from './Song';
import { Vocals } from './Vocals';
import { Timeline } from './Timeline';
import { INSTRUMENT_IDS, instrumentName, instrumentSustain } from '../audio/synth';

const SUSTAINING = INSTRUMENT_IDS.filter((id) => instrumentSustain(id) !== 'oneshot').map((id) => instrumentName(id).toLowerCase()).join(', ');

/** Text fields own the keyboard while focused. Every other control hands it back to the pads. */
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button', 'file'].includes(t.type));

/** Once a dropdown, slider, checkbox or button has been used, drop its focus so pad keys work straight away. */
const releaseFocus = (e: Event) => {
  const t = e.target;
  if (!(t instanceof HTMLElement) || t !== document.activeElement || isTyping(t)) return;
  if (e.type === 'click' && t instanceof HTMLSelectElement) return; // the click that opens a dropdown
  t.blur();
};

function useKeyboard() {
  useEffect(() => {
    const wake = () => void startAudio();
    addEventListener('pointerdown', wake, { once: true });
    addEventListener('keydown', wake, { once: true });
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const ui = store.get().ui;
      // a popup owns the keyboard: nothing reaches pads or transport underneath
      if (ui.modal) {
        if (e.code === 'Escape') { e.preventDefault(); updateUi({ modal: null }); }
        else if (ui.modal === 'help') e.preventDefault();
        return;
      }
      if (e.code === 'F1') { e.preventDefault(); updateUi({ modal: 'help' }); return; }
      if (isTyping(e.target)) {
        // Enter or Escape finishes typing (BPM, names) and gives the keys back to the pads
        if (e.code === 'Enter' || e.code === 'Escape') { e.preventDefault(); (e.target as HTMLElement).blur(); }
        return;
      }
      // pads first: Shift + pad is an accent, so Shift + / must hit the pad, not open help
      const pad = padForCode(e.code);
      if (pad) { e.preventDefault(); if (!e.repeat) padDown(pad.grid, pad.pad, e.shiftKey); return; }
      if (e.key === '?') { e.preventDefault(); updateUi({ modal: 'help' }); return; }
      if (e.code === 'KeyH') { e.preventDefault(); setRepeatHeld(true); return; }
      if (e.repeat) return;
      const actions: Partial<Record<keyof typeof CONTROL_KEYS, () => void>> = {
        Tab: switchGrid, Minus: () => cycleBank(-1), Equal: () => cycleBank(1), Space: () => void togglePlay(),
        Enter: () => void toggleRecord(), Backspace: undoLayer, ArrowUp: () => cycleBank(-1), ArrowDown: () => cycleBank(1), ArrowLeft: () => queueScene(-1), ArrowRight: () => queueScene(1), KeyG: cycleFocus, KeyT: () => cycleLiveParam(-1), KeyY: () => cycleLiveParam(1), KeyN: () => toggleArp(),
        KeyB: tapTempo,
      };
      const fn = actions[e.code as keyof typeof CONTROL_KEYS];
      if (fn) { e.preventDefault(); fn(); }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') setRepeatHeld(false);
      const pad = padForCode(e.code);
      if (pad) padUp(pad.grid, pad.pad);
    };
    // release everything if focus is lost mid-press
    const blur = () => { setRepeatHeld(false); for (const g of [0, 1] as const) for (let i = 0; i < 16; i++) padUp(g, i); };
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    addEventListener('change', releaseFocus);
    addEventListener('click', releaseFocus);
    return () => {
      removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur);
      removeEventListener('change', releaseFocus); removeEventListener('click', releaseFocus);
    };
  }, []);
}

function Header() {
  const ui = useStore((s) => s.ui);
  const project = useStore((s) => s.project);
  const [menu, setMenu] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [latency, setLatency] = useState<string>('');
  const repeat = useStore((s) => s.prefs.repeatRate ?? 4);
  const freeLoop = useStore((s) => !!s.prefs.freeLoop);
  const calibrated = useStore((s) => s.prefs.inputOffsetMs);

  useEffect(() => {
    const t = setInterval(() => { const e = engineIfStarted(); if (e) setLatency(`${e.latencyMs().toFixed(0)}ms out`); }, 2000);
    return () => clearInterval(t);
  }, []);

  const importBundle = async (f: File | undefined) => {
    if (!f) return;
    const choice = confirm('Opening this file replaces your current project.\n\nPress OK to export your current project first, or Cancel to replace it without saving.');
    if (choice) await exportBundle();
    else if (!confirm('Replace the current project without exporting it?')) return;
    try {
      const p = await readBundle(f);
      store.set((s) => ({ ...s, project: p, ui: { ...s.ui, sceneId: p.scenes[0].id, queuedSceneId: null, selectedPad: null } }));
      await startAudio();
      toast(`Opened ${p.name}`);
    } catch (err) { toast(`Could not open: ${(err as Error).message}`); }
  };

  const fresh = () => {
    if (!confirm('Start a new project? The current one is replaced. Export it first if you want to keep it.')) return;
    const p = newProject();
    store.set((s) => ({ ...s, project: p, ui: { ...s.ui, sceneId: p.scenes[0].id, queuedSceneId: null, selectedPad: null } }));
  };

  const beatInBar = Math.floor(ui.beat % 4);
  return (
    <header className="topbar">
      <h1>airjam</h1>
      <input className="pname" value={project.name} onChange={(e) => updateProject((p) => ({ ...p, name: e.target.value }))} aria-label="Project name" />
      <div className="transport">
        <button className={ui.playing ? 'on' : ''} onClick={() => void togglePlay()} title="Space">{ui.playing ? '■ Stop' : '▶ Play'}</button>
        <button className={`rec ${ui.recording !== 'off' ? 'on' : ''}`} onClick={() => void toggleRecord()} title="Enter">
          {ui.recording === 'countin' ? 'Count-in…' : ui.recording === 'on' ? '● Recording' : ui.recording === 'free' ? '● Free loop (Enter on the “one”)' : '● Rec layer'}
        </button>
        <label title="A scene's first layer records with no click or count-in. Your first hit starts the loop, Enter on the next “one” closes it, and the BPM and bars are worked out from it.">
          <input type="checkbox" checked={freeLoop} onChange={(e) => updatePrefs({ freeLoop: e.target.checked })} /> Free
        </label>
        <span className="beats" aria-label="Beat">{[0, 1, 2, 3].map((b) => <i key={b} className={ui.playing && b === beatInBar ? 'on' : ''} />)}</span>
        <label>BPM <input type="number" min={50} max={200} value={project.bpm} onChange={(e) => setBpm(+e.target.value)} /></label>
        <button onPointerDown={tapTempo} title="Tap tempo (B): tap a few times on the beat">Tap</button>
        <label><input type="checkbox" checked={project.metronome} onChange={(e) => updateProject((p) => ({ ...p, metronome: e.target.checked }))} /> Click</label>
        <label title="Note repeat rate: hold H and a pad">Repeat{' '}
          <select value={repeat} onChange={(e) => updatePrefs({ repeatRate: +e.target.value })}>
            <option value={2}>1/8</option><option value={3}>1/8T</option><option value={4}>1/16</option>
          </select>
        </label>
        <label title="How hard kick pads duck the other grid (sidechain pump)">Sidechain <input type="range" min={0} max={1} step={0.05} value={project.sidechain ?? DEFAULT_SIDECHAIN} onChange={(e) => setSidechain(+e.target.value)} /></label>
        <KeyPicker />
      </div>
      <button className="latency" onClick={() => updateUi({ modal: 'calibrate' })} title="Calibrate timing: tap along to clicks so recorded hits land where you meant them">
        {calibrated !== undefined ? `${calibrated}ms calibrated` : latency || 'Calibrate'} ⏱
      </button>
      <button onClick={() => updateUi({ modal: 'chopEditor' })} title="Import audio and chop it onto pads">Import &amp; chop</button>
      <button onClick={() => updateUi({ modal: 'help' })} title="Keyboard shortcuts (F1)" aria-label="Keyboard shortcuts">?</button>
      <div className="menu">
        <button onClick={() => setMenu(!menu)} aria-expanded={menu}>File ▾</button>
        {menu && (
          <div className="menu-pop" onClick={() => setMenu(false)}>
            <button onClick={() => { toast('Rendering track…'); exportTrackWav().catch((e) => toast(e.message)); }}>Export track (WAV)</button>
            <button onClick={() => void exportBundle()}>Export project (.airjam)</button>
            <button onClick={() => fileInput.current?.click()}>Open project (.airjam)…</button>
            <button onClick={fresh}>New project</button>
          </div>
        )}
        <input ref={fileInput} type="file" accept=".airjam,application/zip" hidden onChange={(e) => { void importBundle(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
    </header>
  );
}

/** "1 2 3 4 / Q W E R / …": a grid's key labels, one 4-key row at a time. */
const gridKeys = (labels: string[]) => [0, 4, 8, 12].map((i) => labels.slice(i, i + 4).join(' ')).join(' / ');

const SECTIONS = [
  { title: 'Pads', rows: [[gridKeys(GRID_LABELS[0]), 'left grid'], [gridKeys(GRID_LABELS[1]), 'right grid']] },
];

function HelpModal() {
  const open = useStore((s) => s.ui.modal === 'help');
  if (!open) return null;
  const close = () => updateUi({ modal: null });
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal help" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={(e) => e.stopPropagation()}>
        <header><h2>Keyboard shortcuts</h2><button onClick={close} aria-label="Close">✕</button></header>
        {SECTIONS.map((sec) => (
          <div key={sec.title}>
            <h3>{sec.title}</h3>
            <dl className="keys">{sec.rows.map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}</dl>
          </div>
        ))}
        <h3>Controls</h3>
        <dl className="keys">
          {Object.entries(CONTROL_KEYS).map(([k, v]) => (
            <div key={k}><dt><kbd>{CONTROL_LABELS[k as keyof typeof CONTROL_KEYS]}</kbd></dt><dd>{v}</dd></div>
          ))}
          <div><dt><kbd>Shift</kbd> + pad</dt><dd>accent (louder hit, recorded as an accent)</dd></div>
          <div><dt><kbd>F1</kbd></dt><dd>this help</dd></div>
          <div><dt><kbd>Esc</kbd></dt><dd>close a popup</dd></div>
        </dl>
        <p className="hint">Hold a pad on a {SUSTAINING} sound to sustain it. Gesture moves are never recorded into layers.</p>
      </div>
    </div>
  );
}

export function App() {
  useKeyboard();
  const chop = useStore((s) => s.ui.modal === 'chopEditor');
  const msg = useStore((s) => s.ui.toast);
  const loaded = useStore((s) => s.loaded);
  if (!loaded) return null;
  return (
    <div className="app">
      <Header />
      <main className="layout">
        <div className="main-col">
          <div className="grids">
            <Grid grid={0} />
            <Grid grid={1} />
          </div>
          <Timeline />
        </div>
        <div className="side">
          <Live />
          <Inspector />
          <Mixer />
          <Scenes />
          <Song />
          <Vocals />
        </div>
      </main>
      {chop && <ChopEditor />}
      {msg && <div className="toast" role="status">{msg}</div>}
      <HelpModal />
      <CalibrateModal />
    </div>
  );
}
