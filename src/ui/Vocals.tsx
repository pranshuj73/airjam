// Vocals panel: mic input, cleaning, meter, monitor, room tone, takes. Self-contained so it can
// be mounted as a panel anywhere (it takes no props).
import { useEffect, useRef, useState } from 'react';
import { listInputs } from '../audio/mic';
import { DEFAULT_VOCAL_MIX } from '../audio/vocalChain';
import { setVocalSend } from '../mix';
import { useStore } from '../store';
import type { CleanLevel } from '../types';
import {
  changeInput, closeMic, currentMic, DEFAULT_VOCAL_PREFS, learnRoomTone, openMic, setMonitor, toggleSampleTake, useVocalState,
} from '../vocals';

const CLEAN: { v: CleanLevel; label: string; title: string }[] = [
  { v: 'off', label: 'Off', title: 'Raw mic, no cleaning' },
  { v: 'browser', label: 'Browser', title: "The browser's own call-style noise suppression (can sound watery on singing)" },
  { v: 'light', label: 'Light', title: 'RNNoise: removes fan, hum and room noise, keeps the voice natural' },
  { v: 'strong', label: 'Strong', title: 'RNNoise, plus a gate that turns the take down between phrases (learn the room tone first)' },
];

export function Vocals() {
  const vs = useVocalState();
  const saved = useStore((s) => s.prefs.vocal);
  const prefs = { ...DEFAULT_VOCAL_PREFS, ...saved };
  const vocalMix = useStore((s) => s.project.vocal) ?? DEFAULT_VOCAL_MIX;
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const open = vs.status === 'open';

  // device labels only appear once mic access is granted
  useEffect(() => { void listInputs().then(setInputs); }, [vs.status]);

  return (
    <section className="panel vocals">
      <h2>Vocals</h2>
      <div className="vocal-row">
        {open
          ? <button onClick={closeMic} title="Release the microphone">Mic on ✕</button>
          : <button onClick={() => void openMic()} disabled={vs.status === 'opening'}>{vs.status === 'opening' ? 'Opening…' : 'Turn mic on'}</button>}
        <select
          value={prefs.deviceId ?? ''} aria-label="Microphone input"
          onChange={(e) => void changeInput({ deviceId: e.target.value || undefined })}
        >
          <option value="">Default input</option>
          {inputs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>{d.label || `Input ${i + 1}`}</option>
          ))}
        </select>
      </div>
      {open && <Meter />}
      {vs.message && <p className={`hint ${vs.status === 'error' ? 'warn' : ''}`} role={vs.status === 'error' ? 'alert' : undefined}>{vs.message}</p>}

      <div className="vocal-row" role="radiogroup" aria-label="Clean">
        <span title="Noise suppression">Clean</span>
        {CLEAN.map((c) => (
          <button key={c.v} className={prefs.clean === c.v ? 'on' : ''} title={c.title} aria-pressed={prefs.clean === c.v}
            onClick={() => void changeInput({ clean: c.v })}>{c.label}</button>
        ))}
      </div>
      <div className="vocal-row">
        <button onClick={() => void learnRoomTone()} disabled={!!vs.busy}
          title="Stay quiet for 2 seconds: the gate learns how loud your room is">
          {vs.busy === 'learning' ? 'Listening… stay quiet' : 'Learn room tone'}
        </button>
        <span className="hint">{prefs.floorDb !== undefined ? `room ${prefs.floorDb.toFixed(0)} dB` : 'not learned'}</span>
      </div>
      <label className="vocal-row" title="Hear yourself through the vocal chain while you sing">
        <input type="checkbox" checked={prefs.monitor} onChange={(e) => setMonitor(e.target.checked)} /> Monitor
      </label>
      {prefs.monitor && <p className="hint warn">Headphones only: speakers bleed into the mic and can howl with feedback.</p>}

      <div className="vocal-row">
        <button className={`rec ${vs.busy === 'sample' ? 'on' : ''}`} onClick={() => void toggleSampleTake()}
          disabled={!!vs.busy && vs.busy !== 'sample'}
          title="Record freely; when you stop, the take is cleaned, trimmed and opened in the chop editor">
          {vs.busy === 'sample' ? '■ Stop → chop' : '● Take → chop'}
        </button>
      </div>

      <div className="mixer-grid vocal-sends">
        <span title="Room sound behind the vocal">Reverb</span>
        <input type="range" min={0} max={1} step={0.01} value={vocalMix.reverb} onChange={(e) => setVocalSend('reverb', +e.target.value)} aria-label="Vocal reverb send" />
        <span title="Echoes locked to the tempo">Delay</span>
        <input type="range" min={0} max={1} step={0.01} value={vocalMix.delay} onChange={(e) => setVocalSend('delay', +e.target.value)} aria-label="Vocal delay send" />
      </div>
    </section>
  );
}

/** Input level: green, amber near the top, red when it clips. */
function Meter() {
  const bar = useRef<HTMLDivElement>(null);
  const clip = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0, clipUntil = 0;
    const frame = () => {
      const m = currentMic();
      if (m && bar.current && clip.current) {
        const p = m.peak();
        // dB scale: -60..0 dBFS across the bar
        const db = p > 0 ? 20 * Math.log10(p) : -60;
        const w = Math.max(0, Math.min(1, (db + 60) / 60));
        bar.current.style.transform = `scaleX(${w})`;
        bar.current.dataset.level = db > -3 ? 'hot' : db > -12 ? 'warm' : 'ok';
        if (p >= 0.99) clipUntil = performance.now() + 1500;
        clip.current.hidden = performance.now() > clipUntil;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="vmeter" aria-hidden>
      <div ref={bar} className="vmeter-bar" />
      <span ref={clip} className="vmeter-clip" hidden>CLIP</span>
    </div>
  );
}
