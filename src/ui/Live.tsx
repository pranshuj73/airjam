// Live controls panel (#7): camera, hand overlay, parameter meters, focus, live recording.
import { useEffect, useRef } from 'react';
import { cycleFocus, engineIfStarted, focusLabel, keySemis, pitchSemis, setLive, startAudio } from '../controller';
import { startLiveRecording, stopLiveRecording } from '../export';
import { lastHands, startCamera, stopCamera } from '../gestures';
import { updatePrefs, updateUi, useStore } from '../store';
import { LIVE_PARAMS, type LiveParam } from '../types';
import { color as paletteColor } from './palette';
import { usePanelKeys, type Binding } from './panelKeys';

const NAMES: Record<LiveParam, string> = { volume: 'Volume', filter: 'Filter', pitch: 'Pitch', key: 'Chord / key', fx: 'Reverb + delay' };

export function Live() {
  const ui = useStore((s) => s.ui);
  const prefs = useStore((s) => s.prefs);
  const scenes = useStore((s) => s.project.scenes);
  const video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);

  useEffect(() => () => stopCamera(), []);

  // hand overlay
  useEffect(() => {
    if (ui.camera !== 'on') return;
    let raf = 0;
    const draw = () => {
      const c = overlay.current;
      if (c) {
        const g = c.getContext('2d')!;
        c.width = c.clientWidth; c.height = c.clientHeight;
        g.clearRect(0, 0, c.width, c.height);
        for (const [hand, color] of [[lastHands.left, paletteColor('--hand-left')], [lastHands.right, paletteColor('--hand-right')]] as const) {
          if (!hand) continue;
          g.fillStyle = color;
          for (const p of hand) { g.beginPath(); g.arc(p.x * c.width, p.y * c.height, 3.5, 0, 7); g.fill(); }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [ui.camera]);

  const display = (p: LiveParam, v: number) => {
    if (p === 'pitch') { const s = pitchSemis(v); return `${s > 0 ? '+' : ''}${s} st`; }
    if (p === 'key') return `${keySemis(v) > 0 ? '+' : ''}${keySemis(v)} st`;
    return `${Math.round(v * 100)}%`;
  };

  const toggleCamera = async () => {
    if (ui.camera === 'on' || ui.camera === 'loading') return stopCamera();
    await startAudio();
    if (video.current) void startCamera(video.current);
  };

  const toggleLiveRec = async () => {
    await startAudio();
    const e = engineIfStarted();
    if (!e) return;
    if (ui.liveRecording) stopLiveRecording(); else startLiveRecording(e.stream);
    updateUi({ liveRecording: !ui.liveRecording });
  };

  // keyboard: c camera, j/k parameter, h/l adjust (H/L coarse), f focus, 1 one-hand, s swap, r record
  const selectParam = (d: 1 | -1) => {
    const i = ui.liveSelected ? LIVE_PARAMS.indexOf(ui.liveSelected) : d > 0 ? -1 : LIVE_PARAMS.length;
    updateUi({ liveSelected: LIVE_PARAMS[Math.max(0, Math.min(LIVE_PARAMS.length - 1, i + d))] });
  };
  const adjust = (d: number) => {
    const p = ui.liveSelected ?? 'volume';
    if (!ui.liveSelected) updateUi({ liveSelected: p });
    setLive(p, ui.live[p] + d);
  };
  usePanelKeys('live', (): Binding[] => [
    { key: 'j', label: 'next param', group: 'param', run: () => selectParam(1), repeat: true },
    { key: 'k', label: 'previous param', group: 'param', run: () => selectParam(-1), repeat: true },
    { key: 'ArrowDown', label: 'next param', group: 'param', run: () => selectParam(1), repeat: true },
    { key: 'ArrowUp', label: 'previous param', group: 'param', run: () => selectParam(-1), repeat: true },
    { key: 'h', label: 'less', group: 'param', run: () => adjust(-0.02), repeat: true },
    { key: 'l', label: 'more', group: 'param', run: () => adjust(0.02), repeat: true },
    { key: 'ArrowLeft', label: 'less', group: 'param', run: () => adjust(-0.02), repeat: true },
    { key: 'ArrowRight', label: 'more', group: 'param', run: () => adjust(0.02), repeat: true },
    { key: 'H', label: 'less ×5', group: 'param', run: () => adjust(-0.1), repeat: true },
    { key: 'L', label: 'more ×5', group: 'param', run: () => adjust(0.1), repeat: true },
    { key: 'c', label: ui.camera === 'on' ? 'camera off' : 'camera on', group: 'camera', run: () => void toggleCamera() },
    { key: 'f', label: 'cycle focus', group: 'camera', run: cycleFocus },
    { key: '1', label: 'one-hand mode', group: 'camera', run: () => updatePrefs({ oneHandMode: !prefs.oneHandMode }) },
    { key: 's', label: 'swap hands', group: 'camera', run: () => updatePrefs({ swapHands: !prefs.swapHands }) },
    { key: 'u', label: 'GPU', group: 'camera', run: () => updatePrefs({ gpu: !prefs.gpu }) },
    { key: 'r', label: ui.liveRecording ? 'stop & save' : 'record performance', group: 'record', run: () => void toggleLiveRec() },
  ]);

  return (
    <section className="panel live" data-panel="live">
      <h2>Live controls</h2>
      <div className="cam">
        <video ref={video} playsInline muted className={ui.camera === 'on' ? '' : 'hidden'} />
        <canvas ref={overlay} className="overlay" />
        {ui.camera !== 'on' && (
          <div className="cam-placeholder">
            {ui.camera === 'loading' ? 'Starting camera…' : ui.camera === 'error' ? `Camera error: ${ui.cameraInfo}` : 'Camera off'}
          </div>
        )}
        {ui.camera === 'on' && <span className="fps">{ui.cameraInfo}</span>}
      </div>
      <div className="row">
        <button className={ui.camera === 'on' ? 'on' : ''} onClick={toggleCamera} title="c">{ui.camera === 'on' ? 'Stop camera' : 'Start camera'}</button>
        <label><input type="checkbox" checked={prefs.oneHandMode} onChange={(e) => updatePrefs({ oneHandMode: e.target.checked })} /> One-hand mode</label>
        <label><input type="checkbox" checked={prefs.swapHands} onChange={(e) => updatePrefs({ swapHands: e.target.checked })} /> Swap hands</label>
        <label title="Applies next time the camera starts"><input type="checkbox" checked={prefs.gpu} onChange={(e) => updatePrefs({ gpu: e.target.checked })} /> GPU</label>
      </div>
      <p className="hint">
        {prefs.oneHandMode
          ? 'Pick a parameter with T / Y (or click it). Right hand sets it: fist = 0, open palm = full. Left hand plays pads.'
          : 'Left hand: hold up 1–5 fingers to pick a parameter (fist releases it). Right hand sets it: fist = 0, open palm = full.'}
      </p>

      <div className="row">
        <span>Focus: <b>{focusLabel(ui.focus, scenes)}</b></span>
        <button onClick={cycleFocus} title="f (G while playing)">Cycle focus</button>
      </div>

      <ul className="meters">
        {LIVE_PARAMS.map((p, i) => (
          <li key={p} className={ui.liveSelected === p ? 'selected' : ''}>
            <span className="fingers">{i + 1}</span>
            <span className="pname" onClick={() => updateUi({ liveSelected: ui.liveSelected === p ? null : p })} role="button">{NAMES[p]}</span>
            <input type="range" min={0} max={1} step={0.001} value={ui.live[p]} onChange={(e) => setLive(p, +e.target.value)} aria-label={NAMES[p]} />
            <span className="pval">{display(p, ui.live[p])}</span>
          </li>
        ))}
      </ul>

      <div className="row">
        <button className={ui.liveRecording ? 'rec on' : 'rec'} onClick={toggleLiveRec}>{ui.liveRecording ? '■ Stop & save recording' : '● Record performance'}</button>
      </div>
    </section>
  );
}
