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
        {own.filter((b) => b.hint !== false && !b.hidden).map((b) => <span key={b.key}><kbd>{b.display ?? b.key}</kbd> {b.label}</span>)}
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
      <div className="sl-row sl-display">
        <span className={`sl-mode mode-${kb.mode}`}>-- {mode} --</span>
        <span className="sl-led" title={playing ? 'Playing' : 'Stopped'}>
          <i className={`led play ${playing ? 'on' : ''}`} aria-hidden /><span className={playing ? 'sl-on' : ''}>{playing ? 'PLAY' : 'STOP'}</span>
        </span>
        <span className="sl-led" title="Recording">
          <i className={`led rec ${rec ? 'on' : ''} ${recording === 'countin' ? 'blink' : ''}`} aria-hidden />
          {rec ? <span className="sl-rec">{rec.replace('● ', '')}</span> : <span className="sl-dim">REC</span>}
        </span>
        <span className="sl-field"><b>{bpm}</b><small>BPM</small></span>
        <span className="sl-field"><b>{key.tonic}</b><small>{key.scale}</small></span>
        <span className="sl-field sl-pos"><b>{playing ? `${bar}.${b}` : '–.–'}</b><small>BAR</small></span>
        <span className="sl-field sl-scene"><b>{scene.name}</b>{queued && <small>→ {queued}</small>}</span>
        {song && <span className="sl-field"><b>{song.index + 1}·{song.pass + 1}</b><small>SONG</small></span>}
        <span className="sl-msg" role="status">{toast}</span>
        <button className="sl-lat" onClick={() => updateUi({ modal: 'calibrate' })} title="Calibrate timing (Space r k)">
          ⏱ {calibrated !== undefined ? `${calibrated}ms cal` : latency || 'calibrate'}
        </button>
      </div>
    </footer>
  );
}
