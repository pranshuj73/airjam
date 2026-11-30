// Live controls panel (#7): camera, hand overlay, parameter meters, focus, live recording.
import { useEffect, useRef } from 'react';
import { cycleFocus, engineIfStarted, focusLabel, keySemis, pitchSemis, setLive, startAudio, vibeIndex } from '../controller';
import { startLiveRecording, stopLiveRecording } from '../export';
import { lastHands, startCamera, stopCamera } from '../gestures';
import { updatePrefs, updateUi, useStore } from '../store';
import { VIBES } from '../theory';
import { LIVE_PARAMS, type LiveParam } from '../types';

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
        for (const [hand, color] of [[lastHands.left, '#f5b942'], [lastHands.right, '#5cc8ff']] as const) {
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
    if (p === 'key') return prefs.trainingWheels ? VIBES[vibeIndex(v)].name : `${keySemis(v) > 0 ? '+' : ''}${keySemis(v)} st`;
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

  return (
    <section className="panel live">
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
        <button className={ui.camera === 'on' ? 'on' : ''} onClick={toggleCamera}>{ui.camera === 'on' ? 'Stop camera' : 'Start camera'}</button>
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
        <button onClick={cycleFocus} title="G">Cycle focus (G)</button>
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
      {prefs.trainingWheels && <p className="hint">Training wheels: chord/key swaps the vibe, pitch moves in octaves and fifths, and ranges are capped.</p>}

      <div className="row">
        <button className={ui.liveRecording ? 'rec on' : 'rec'} onClick={toggleLiveRec}>{ui.liveRecording ? '■ Stop & save recording' : '● Record performance'}</button>
      </div>
    </section>
  );
}
