import { PANEL_LEADER, PANEL_TITLES } from '../commands';
import { CONTROL_KEYS, CONTROL_LABELS, GRID_LABELS } from '../keymap';
import { type PanelId, SIDE_PANELS, updateUi, useStore } from '../store';
import { CalibrateModal } from './Calibrate';
import { ChopEditor } from './ChopEditor';
import { Grid } from './Grid';
import { Inspector } from './Inspector';
import { Live } from './Live';
import { Mixer } from './Mixer';
import { Scenes } from './Scenes';
import { Song } from './Song';
import { Timeline } from './Timeline';
import { ProjectPanel } from './ProjectPanel';
import { StatusLine } from './StatusLine';
import { useKeyboard } from './keyboard';
import { WhichKey } from './WhichKey';
import { INSTRUMENT_IDS, instrumentName, instrumentSustain } from '../audio/synth';

const SUSTAINING = INSTRUMENT_IDS.filter((id) => instrumentSustain(id) !== 'oneshot').map((id) => instrumentName(id).toLowerCase()).join(', ');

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

const SIDE: Record<Exclude<PanelId, 'timeline'>, () => React.JSX.Element> = {
  pad: Inspector, mix: Mixer, scenes: Scenes, song: Song, live: Live, project: ProjectPanel,
};

/** The side column: one panel at a time (all stay mounted so the camera keeps running). */
function Side() {
  const side = useStore((s) => s.ui.sidePanel);
  return (
    <aside className="side">
      <nav className="tabs" aria-label="Panels">
        {SIDE_PANELS.map((p) => (
          <button key={p} className={p === side ? 'on' : ''} onClick={() => updateUi({ sidePanel: p })} title={`Space ${PANEL_LEADER[p]}`}>
            <kbd>{PANEL_LEADER[p]}</kbd>{PANEL_TITLES[p]}
          </button>
        ))}
      </nav>
      <div className="side-body">
        {SIDE_PANELS.map((p) => {
          const Panel = SIDE[p as keyof typeof SIDE];
          return <div key={p} className="side-slot" hidden={p !== side}><Panel /></div>;
        })}
      </div>
    </aside>
  );
}

export function App() {
  useKeyboard();
  const chop = useStore((s) => s.ui.modal === 'chopEditor');
  const loaded = useStore((s) => s.loaded);
  if (!loaded) return null;
  return (
    <div className="app">
      <main className="layout">
        <div className="main-col">
          <div className="grids">
            <Grid grid={0} />
            <Grid grid={1} />
          </div>
          <Timeline />
        </div>
        <Side />
      </main>
      <StatusLine />
      {chop && <ChopEditor />}
      <WhichKey />
      <HelpModal />
      <CalibrateModal />
    </div>
  );
}
