// The vim-like status line: the keys you can press now (top row) and the state of the jam
// (mode, transport, tempo, key, position, scene, messages).
import { useEffect, useState } from 'react';
import { PANEL_TITLES } from '../commands';
import { engineIfStarted } from '../controller';
import { projectKey } from '../harmony';
import { currentScene, updateUi, useStore } from '../store';
import { GENERIC_HINT, ownBindings } from './panelKeys';

const PLAY_HINT: [string, string][] = [
  ['Space', 'leader'], ['`', 'play/stop'], ['⏎', 'record'], ['Tab', 'grid'], ['⇧+pad', 'accent'], ['H+pad', 'repeat'], ['F1', 'help'],
];

function KeyHints() {
  const kb = useStore((s) => s.ui.kb);
  // re-read the panel's bindings when the store changes (they may depend on its state)
  useStore((s) => s.project);
  if (kb.mode === 'leader') return <span className="sl-keys"><span className="hint">Space {[...kb.seq].join(' ')} … pick a key · Esc cancel · ⌫ back</span></span>;
  if (kb.mode === 'palette') return <span className="sl-keys"><span className="hint">type to search · ↑/↓ choose · ⏎ run · Esc close</span></span>;
  if (kb.mode === 'panel' && kb.panel) {
    const own = ownBindings(kb.panel);
    return (
      <span className="sl-keys">
        {own.filter((b) => b.hint !== false).map((b) => <span key={b.key}><kbd>{b.display ?? b.key}</kbd> {b.label}</span>)}
        <span className="hint">{GENERIC_HINT}</span>
        <span><kbd>Space</kbd> leader</span><span><kbd>`</kbd> play/stop</span><span><kbd>Esc</kbd> back to pads</span>
      </span>
    );
  }
  return <span className="sl-keys">{PLAY_HINT.map(([k, v]) => <span key={k}><kbd>{k}</kbd> {v}</span>)}</span>;
}

export function StatusLine() {
  const kb = useStore((s) => s.ui.kb);
  const playing = useStore((s) => s.ui.playing);
  const recording = useStore((s) => s.ui.recording);
  const beat = useStore((s) => s.ui.beat);
  const bpm = useStore((s) => s.project.bpm);
  const key = useStore((s) => projectKey(s.project));
  const scene = useStore((s) => currentScene(s));
  const queued = useStore((s) => s.project.scenes.find((x) => x.id === s.ui.queuedSceneId)?.name);
  const song = useStore((s) => s.ui.arrangeAt);
  const toast = useStore((s) => s.ui.toast);
  const calibrated = useStore((s) => s.prefs.inputOffsetMs);
  const [latency, setLatency] = useState('');
  useEffect(() => {
    const t = setInterval(() => { const e = engineIfStarted(); if (e) setLatency(`${e.latencyMs().toFixed(0)}ms`); }, 2000);
    return () => clearInterval(t);
  }, []);

  const mode = kb.mode === 'panel' && kb.panel ? PANEL_TITLES[kb.panel].toUpperCase() : kb.mode.toUpperCase();
  const bar = Math.floor(beat / 4) + 1, b = Math.floor(beat % 4) + 1;
  const rec = recording === 'countin' ? 'COUNT-IN' : recording === 'on' ? '● REC' : recording === 'free' ? '● FREE LOOP' : null;

  return (
    <footer className="status-line">
      <div className="sl-row"><KeyHints /></div>
      <div className="sl-row">
        <span className={`sl-mode mode-${kb.mode}`}>-- {mode} --</span>
        <span className={playing ? 'sl-on' : ''}>{playing ? '▶' : '■'}</span>
        {rec && <span className="sl-rec">{rec}</span>}
        <span>{bpm} bpm</span>
        <span>{key.tonic} {key.scale}</span>
        <span className="sl-pos">{playing ? `${bar}.${b}` : '–.–'}</span>
        <span>{scene.name}{queued && <> → {queued}</>}</span>
        {song && <span>song {song.index + 1}·{song.pass + 1}</span>}
        <span className="sl-msg" role="status">{toast}</span>
        <button className="sl-lat" onClick={() => updateUi({ modal: 'calibrate' })} title="Calibrate timing (Space r k)">
          ⏱ {calibrated !== undefined ? `${calibrated}ms cal` : latency || 'calibrate'}
        </button>
      </div>
    </footer>
  );
}
