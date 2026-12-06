import { PANEL_LEADER, PANEL_TITLES } from '../commands';
import { type PanelId, SIDE_PANELS, updateUi, useStore } from '../store';
import { CalibrateModal } from './Calibrate';
import { ChopEditor } from './ChopEditor';
import { Grid } from './Grid';
import { Inspector } from './Inspector';
import { Live } from './Live';
import { Mixer } from './Mixer';
import { Scenes } from './Scenes';
import { Song } from './Song';
import { Vocals } from './Vocals';
import { Timeline } from './Timeline';
import { ProjectPanel } from './ProjectPanel';
import { StatusLine } from './StatusLine';
import { useKeyboard } from './keyboard';
import { WhichKey } from './WhichKey';
import { HelpModal } from './Help';
import { Palette } from './Palette';

const SIDE: Record<Exclude<PanelId, 'timeline'>, () => React.JSX.Element> = {
  pad: Inspector, mix: Mixer, scenes: Scenes, song: Song, live: Live, vocals: Vocals, project: ProjectPanel,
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
      <Palette />
      <HelpModal />
      <CalibrateModal />
    </div>
  );
}
