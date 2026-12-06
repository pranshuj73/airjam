// Timing calibration: tap along to clicks, and the median lag becomes the record offset.
import { useEffect, useRef, useState } from 'react';
import { audioNow, engineIfStarted, playCalibrationClicks } from '../controller';
import { calibrationOffset } from '../groove';
import { updatePrefs, updateUi, useStore } from '../store';

const CLICKS = 12; // 4 to settle into, 8 to tap along to
const GAP = 0.6; // 100 BPM

type Phase = { kind: 'idle' } | { kind: 'running'; clicks: number[] } | { kind: 'done'; ms: number | null };

export function CalibrateModal() {
  const open = useStore((s) => s.ui.modal === 'calibrate');
  const saved = useStore((s) => s.prefs.inputOffsetMs);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [count, setCount] = useState(0);
  const taps = useRef<number[]>([]);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const tap = () => {
    if (phaseRef.current.kind !== 'running') return;
    taps.current.push(audioNow());
    setCount(taps.current.length);
  };

  const start = async () => {
    taps.current = [];
    setCount(0);
    const clicks = await playCalibrationClicks(CLICKS, GAP);
    setPhase({ kind: 'running', clicks });
    setTimeout(() => {
      const off = calibrationOffset(taps.current, clicks);
      setPhase({ kind: 'done', ms: off === null ? null : Math.round(off * 1000) });
    }, (clicks[CLICKS - 1] - audioNow() + GAP) * 1000);
  };

  // any key taps (the app's own key handler stands aside while a popup is open)
  useEffect(() => {
    if (!open) return;
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      tap();
    };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, [open]);

  useEffect(() => { if (!open) setPhase({ kind: 'idle' }); }, [open]);

  if (!open) return null;
  const close = () => updateUi({ modal: null });
  const estimate = engineIfStarted()?.latencyMs();
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal help" role="dialog" aria-modal="true" aria-label="Calibrate timing" onClick={(e) => e.stopPropagation()}>
        <header><h2>Calibrate timing</h2><button onClick={close} aria-label="Close">✕</button></header>
        <p>
          Your speakers and keyboard add a small delay, so hits land a little after the beat you hear.
          Tap any key (or the big button) in time with the clicks. Listen to the first 4, then tap along to the rest.
        </p>
        <p className="hint">
          Now using: {saved !== undefined ? <b>{saved} ms (calibrated)</b> : <>the browser's estimate{estimate !== undefined ? ` (${estimate.toFixed(0)} ms)` : ''}</>}
          {saved !== undefined && <> · <button onClick={() => updatePrefs({ inputOffsetMs: undefined })}>Reset</button></>}
        </p>
        {phase.kind === 'running' ? (
          <button className="cal-pad" onPointerDown={(e) => { e.preventDefault(); tap(); }}>Tap ({count})</button>
        ) : (
          <button className="cal-pad" onClick={() => void start()}>{phase.kind === 'done' ? 'Try again' : 'Start'}</button>
        )}
        {phase.kind === 'done' && (
          phase.ms === null
            ? <p>Not enough taps landed near the clicks. Try again and tap along with each click.</p>
            : (
              <div className="modal-actions">
                <span className="hint">You tap <b>{phase.ms} ms</b> {phase.ms >= 0 ? 'after' : 'before'} the click you hear.</span>
                <button onClick={() => { updatePrefs({ inputOffsetMs: phase.ms! }); close(); }}>Use this</button>
              </div>
            )
        )}
      </div>
    </div>
  );
}
