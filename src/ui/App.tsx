import { useEffect, useRef, useState } from 'react';
import {
  cycleBank, cycleFocus, cycleLiveParam, engineIfStarted, padDown, padUp, queueScene, setBpm, startAudio, syncKeyToVibe, switchGrid, toggleRecord, togglePlay, undoLayer,
} from '../controller';
import { exportBundle, exportTrackWav, readBundle } from '../export';
import { CONTROL_KEYS, CONTROL_LABELS, padForCode } from '../keymap';
import { newProject, store, toast, updatePrefs, updateProject, updateUi, useStore } from '../store';
import { VIBES } from '../theory';
import { ChopEditor } from './ChopEditor';
import { Grid } from './Grid';
import { Inspector } from './Inspector';
import { Live } from './Live';
import { Scenes } from './Scenes';

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'INPUT' && !['range', 'checkbox'].includes((t as HTMLInputElement).type) || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');

function useKeyboard() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (store.get().ui.chopEditor) return;
      const pad = padForCode(e.code);
      if (pad) { e.preventDefault(); if (!e.repeat) padDown(pad.grid, pad.pad); return; }
      if (e.repeat) return;
      const actions: Partial<Record<keyof typeof CONTROL_KEYS, () => void>> = {
        Tab: switchGrid, Minus: () => cycleBank(-1), Equal: () => cycleBank(1), Space: () => void togglePlay(),
        Enter: () => void toggleRecord(), Backspace: undoLayer, ArrowLeft: () => queueScene(-1), ArrowRight: () => queueScene(1), KeyG: cycleFocus, KeyT: () => cycleLiveParam(-1), KeyY: () => cycleLiveParam(1),
      };
      const fn = actions[e.code as keyof typeof CONTROL_KEYS];
      if (fn) { e.preventDefault(); fn(); }
    };
    const up = (e: KeyboardEvent) => {
      const pad = padForCode(e.code);
      if (pad) padUp(pad.grid, pad.pad);
    };
    // release everything if focus is lost mid-press
    const blur = () => { for (const g of [0, 1] as const) for (let i = 0; i < 16; i++) padUp(g, i); };
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur); };
  }, []);
}

function Header() {
  const ui = useStore((s) => s.ui);
  const project = useStore((s) => s.project);
  const prefs = useStore((s) => s.prefs);
  const [menu, setMenu] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [latency, setLatency] = useState<string>('');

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
      <nav className="modes" role="tablist">
        <button role="tab" aria-selected={ui.mode === 'record'} className={ui.mode === 'record' ? 'on' : ''} onClick={() => updateUi({ mode: 'record' })}>Record mode</button>
        <button role="tab" aria-selected={ui.mode === 'live'} className={ui.mode === 'live' ? 'on' : ''} onClick={() => updateUi({ mode: 'live' })}>Live mode</button>
      </nav>
      <div className="transport">
        <button className={ui.playing ? 'on' : ''} onClick={() => void togglePlay()} title="Space">{ui.playing ? '■ Stop' : '▶ Play'}</button>
        <button className={`rec ${ui.recording !== 'off' ? 'on' : ''}`} onClick={() => void toggleRecord()} title="Enter">
          {ui.recording === 'countin' ? 'Count-in…' : ui.recording === 'on' ? '● Recording' : '● Rec layer'}
        </button>
        <span className="beats" aria-label="Beat">{[0, 1, 2, 3].map((b) => <i key={b} className={ui.playing && b === beatInBar ? 'on' : ''} />)}</span>
        <label>BPM <input type="number" min={50} max={200} value={project.bpm} onChange={(e) => setBpm(+e.target.value)} /></label>
        <label><input type="checkbox" checked={project.metronome} onChange={(e) => updateProject((p) => ({ ...p, metronome: e.target.checked }))} /> Click</label>
      </div>
      <div className="tw">
        <label title="Opt-in: curated chords that always sound good, safe gesture ranges">
          <input type="checkbox" checked={prefs.trainingWheels} onChange={(e) => { updatePrefs({ trainingWheels: e.target.checked }); syncKeyToVibe(); }} /> Training wheels
        </label>
        {prefs.trainingWheels && (
          <select value={prefs.vibe} onChange={(e) => { updatePrefs({ vibe: +e.target.value }); setBpm(VIBES[+e.target.value].bpm); syncKeyToVibe(); }} aria-label="Vibe">
            {VIBES.map((v, i) => <option key={v.name} value={i}>{v.name}</option>)}
          </select>
        )}
      </div>
      <span className="latency">{latency}</span>
      <button onClick={() => updateUi({ chopEditor: true })} title="Import audio and chop it onto pads">Import &amp; chop</button>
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

function KeyHelp() {
  return (
    <footer className="keys-help">
      {Object.entries(CONTROL_KEYS).map(([k, v]) => (
        <span key={k}><kbd>{CONTROL_LABELS[k as keyof typeof CONTROL_KEYS]}</kbd> {v}</span>
      ))}
    </footer>
  );
}

function StartOverlay() {
  const [started, setStarted] = useState(false);
  if (started) return null;
  return (
    <div className="modal-backdrop">
      <div className="modal start">
        <h2>airjam</h2>
        <p>Play the left grid with <kbd>1–4 Q–R A–F Z–V</kbd> and the right grid with <kbd>7–0 U–P J–; M–/</kbd>.</p>
        <p>Build a track in <b>Record mode</b>, then perform over it with your hands in <b>Live mode</b>.</p>
        <button className="primary" autoFocus onClick={() => { setStarted(true); void startAudio(); }}>Start</button>
      </div>
    </div>
  );
}

export function App() {
  useKeyboard();
  const mode = useStore((s) => s.ui.mode);
  const chop = useStore((s) => s.ui.chopEditor);
  const msg = useStore((s) => s.ui.toast);
  const loaded = useStore((s) => s.loaded);
  if (!loaded) return null;
  return (
    <div className="app">
      <Header />
      <main className={`layout mode-${mode}`}>
        <div className="grids">
          <Grid grid={0} />
          <Grid grid={1} />
        </div>
        <div className="side">
          {mode === 'live' ? <Live /> : <Inspector />}
          <Scenes />
        </div>
      </main>
      <KeyHelp />
      {chop && <ChopEditor />}
      {msg && <div className="toast" role="status">{msg}</div>}
      <StartOverlay />
    </div>
  );
}
