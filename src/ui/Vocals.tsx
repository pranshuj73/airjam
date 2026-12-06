// Vocals panel: mic input, cleaning, meter, monitor, room tone, takes. Self-contained so it can
// be mounted as a panel anywhere (it takes no props).
import { useEffect, useRef, useState } from 'react';
import { listInputs } from '../audio/mic';
import { DEFAULT_VOCAL_MIX } from '../audio/vocalChain';
import { setVocalSend } from '../mix';
import { currentScene, useStore } from '../store';
import type { CleanLevel } from '../types';
import {
  changeInput, chopTake, closeMic, currentMic, DEFAULT_VOCAL_PREFS, deleteTake, learnRoomTone, openMic, recordLayerTake,
  selectTake, setMonitor, stopLayerTake, toggleSampleTake, useVocalState,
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
    <section className="panel vocals" data-panel="vocals">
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

      <VocalLayers />

      <div className="mixer-grid vocal-sends">
        <span title="Room sound behind the vocal">Reverb</span>
        <input type="range" min={0} max={1} step={0.01} value={vocalMix.reverb} onChange={(e) => setVocalSend('reverb', +e.target.value)} aria-label="Vocal reverb send" />
        <span title="Echoes locked to the tempo">Delay</span>
        <input type="range" min={0} max={1} step={0.01} value={vocalMix.delay} onChange={(e) => setVocalSend('delay', +e.target.value)} aria-label="Vocal delay send" />
      </div>
    </section>
  );
}

/** The current scene's audio layers: record new loops, pick the take that plays. */
function VocalLayers() {
  const vs = useVocalState();
  const layers = useStore((s) => currentScene(s).layers);
  const names = useStore((s) => s.project.samples);
  const vocal = layers.filter((l) => l.audio);
  const rec = vs.layerRec;
  const nameOf = (id: string) => names.find((x) => x.id === id)?.name.replace(/\.wav$/, '') ?? 'take';
  const status = rec && (rec.recording ? `Recording take ${rec.pass + 1}… (every loop pass is a take)` : 'Count-in… sing from the next bar');
  return (
    <div className="vocal-layers">
      <div className="vocal-row">
        {rec
          ? <button className="rec on" onClick={() => void stopLayerTake()}>■ Stop takes</button>
          : <button className="rec" onClick={() => void recordLayerTake()} disabled={!!vs.busy}
            title="Record a vocal loop into a new layer: punches in on the next bar, one take per loop pass">● New vocal layer</button>}
        {status && <span className="hint">{status}</span>}
      </div>
      {vocal.map((l) => (
        <div key={l.id} className="vocal-layer">
          <div className="vocal-row">
            <strong>{l.name}</strong>
            {!rec && <button onClick={() => void recordLayerTake(l.id)} disabled={!!vs.busy} title="Record more takes on this layer">● More takes</button>}
          </div>
          <ul className="vocal-takes" aria-label={`${l.name} takes`}>
            {l.audio!.takes.map((t) => (
              <li key={t} className={t === l.audio!.sampleId ? 'current' : ''}>
                <label>
                  <input type="radio" name={`take-${l.id}`} checked={t === l.audio!.sampleId} onChange={() => selectTake(l.id, t)} />
                  {nameOf(t)}
                </label>
                <button onClick={() => chopTake(t)} title="Open this take in the chop editor">Chop</button>
                <button onClick={() => void deleteTake(l.id, t)} title="Delete this take" aria-label="Delete take">✕</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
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
