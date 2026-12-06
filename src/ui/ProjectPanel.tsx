// Project settings: name, tempo, click, recording options, key, sidechain, timing and files.
// (What used to live in the top bar; one side panel, so nothing scrolls.)
import { DEFAULT_SIDECHAIN } from '../audio/engine';
import { COMMANDS } from '../commands';
import { setBpm, setSidechain, tapTempo } from '../controller';
import { updatePrefs, updateProject, updateUi, useStore } from '../store';
import { useRef } from 'react';
import { KeyPicker } from './KeyPicker';
import { usePanelKeys, type Binding } from './panelKeys';

const run = (id: string) => () => COMMANDS.find((c) => c.id === id)?.run();

export function ProjectPanel() {
  const project = useStore((s) => s.project);
  const repeat = useStore((s) => s.prefs.repeatRate ?? 4);
  const freeLoop = useStore((s) => !!s.prefs.freeLoop);
  const calibrated = useStore((s) => s.prefs.inputOffsetMs);
  const name = useRef<HTMLInputElement>(null);

  // j/k/h/l/Enter come from the generic focus ring (fields in order); these are the quick keys.
  usePanelKeys('project', (): Binding[] => [
    { key: 'n', label: 'rename', group: 'project', run: () => { name.current?.focus(); name.current?.select(); } },
    { key: '=', label: 'BPM +1', group: 'tempo', run: () => setBpm(project.bpm + 1), repeat: true },
    { key: '-', label: 'BPM −1', group: 'tempo', run: () => setBpm(project.bpm - 1), repeat: true },
    { key: '+', label: 'BPM +10', group: 'tempo', run: () => setBpm(project.bpm + 10), repeat: true },
    { key: '_', label: 'BPM −10', group: 'tempo', run: () => setBpm(project.bpm - 10), repeat: true },
    { key: 'b', label: 'tap tempo', group: 'tempo', run: tapTempo },
    { key: 'c', label: 'click', group: 'record', run: run('click') },
    { key: 'f', label: 'free loop', group: 'record', run: run('free') },
    { key: 'r', label: 'repeat rate', group: 'record', run: run('repeat') },
    { key: 'C', label: 'calibrate', group: 'record', run: run('calibrate') },
    { key: 't', label: 'tonic +', group: 'key', run: run('key.next'), repeat: true },
    { key: 'T', label: 'tonic −', group: 'key', run: run('key.prev'), repeat: true },
    { key: 's', label: 'scale +', group: 'key', run: run('scale.next'), repeat: true },
    { key: 'S', label: 'scale −', group: 'key', run: run('scale.prev'), repeat: true },
    { key: 'i', label: 'hints', group: 'key', run: run('hints') },
    { key: 'w', label: 'save .airjam', group: 'file', run: run('file.save') },
    { key: 'o', label: 'open .airjam', group: 'file', run: run('file.open') },
    { key: 'e', label: 'export WAV', group: 'file', run: run('export.track') },
    { key: 'I', label: 'import & chop', group: 'file', run: run('chop') },
    { key: 'N', label: 'new project', group: 'file', run: run('file.new') },
  ]);

  return (
    <section className="panel project" data-panel="project">
      <h2>Project</h2>
      <div className="form">
        <label>Name <input ref={name} value={project.name} onChange={(e) => updateProject((p) => ({ ...p, name: e.target.value }))} /></label>
        <label>BPM
          <span className="row inline">
            <input type="number" min={50} max={200} value={project.bpm} onChange={(e) => setBpm(+e.target.value)} />
            <button onPointerDown={tapTempo} title="Tap tempo (b here, B while playing)">Tap</button>
          </span>
        </label>
        <label>Click <input type="checkbox" checked={project.metronome} onChange={(e) => updateProject((p) => ({ ...p, metronome: e.target.checked }))} /></label>
        <label title="A scene's first layer records with no click or count-in; the first hit starts it, Enter on the next “one” closes it, and BPM and bars are worked out from it.">
          Free first loop <input type="checkbox" checked={freeLoop} onChange={(e) => updatePrefs({ freeLoop: e.target.checked })} />
        </label>
        <label title="Note repeat rate: hold H and a pad">Repeat
          <select value={repeat} onChange={(e) => updatePrefs({ repeatRate: +e.target.value })}>
            <option value={2}>1/8</option><option value={3}>1/8T</option><option value={4}>1/16</option>
          </select>
        </label>
        <label title="How hard kick pads duck the other grid (sidechain pump)">Sidechain
          <input type="range" min={0} max={1} step={0.05} value={project.sidechain ?? DEFAULT_SIDECHAIN} onChange={(e) => setSidechain(+e.target.value)} />
        </label>
      </div>
      <h2>Key</h2>
      <KeyPicker />
      <h2>Timing</h2>
      <div className="row">
        <button onClick={() => updateUi({ modal: 'calibrate' })}>Calibrate timing…</button>
        <span className="hint">{calibrated !== undefined ? `${calibrated}ms calibrated` : 'using the browser estimate'}</span>
      </div>
      <h2>Files</h2>
      <div className="row">
        <button onClick={run('chop')}>Import &amp; chop…</button>
        <button onClick={run('export.track')}>Export track WAV</button>
        <button onClick={run('file.save')}>Save .airjam</button>
        <button onClick={run('file.open')}>Open .airjam…</button>
        <button onClick={run('file.new')}>New project</button>
      </div>
    </section>
  );
}
