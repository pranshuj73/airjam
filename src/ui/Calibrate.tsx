// Timing calibration: tap along to clicks, and the median lag becomes the record offset.
// Keys: Enter starts (or tries again) and taps while running; every pad key taps too;
// y uses the result; Backspace resets to the browser's estimate; Esc closes.
import { useEffect, useRef, useState } from 'react';
import { audioNow, engineIfStarted, playCalibrationClicks } from '../controller';
import { calibrationOffset } from '../groove';
import { GRID_LABELS } from '../keymap';
import { updatePrefs, updateUi, useStore } from '../store';
import { KeyStrip } from './KeyStrip';
import { type Binding, usePanelKeys } from './panelKeys';

const CLICKS = 12; // 4 to settle into, 8 to tap along to
const GAP = 0.6; // 100 BPM

type Phase = { kind: 'idle' } | { kind: 'running'; clicks: number[] } | { kind: 'done'; ms: number | null };

/** The characters the 32 pad keys type (lower case), each a tap key while calibrating. */
const PAD_CHARS = [...new Set(GRID_LABELS.flat().map((k) => k.toLowerCase()))];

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
    if (phaseRef.current.kind === 'running') return;
    taps.current = [];
    setCount(0);
    const clicks = await playCalibrationClicks(CLICKS, GAP);
    setPhase({ kind: 'running', clicks });
    setTimeout(() => {
      const off = calibrationOffset(taps.current, clicks);
      setPhase({ kind: 'done', ms: off === null ? null : Math.round(off * 1000) });
    }, (clicks[CLICKS - 1] - audioNow() + GAP) * 1000);
  };

  const close = () => updateUi({ modal: null });
  const use = () => { const p = phaseRef.current; if (p.kind === 'done' && p.ms !== null) { updatePrefs({ inputOffsetMs: p.ms }); close(); } };

  usePanelKeys('calibrate', () => {
    const p = phaseRef.current;
    const b: Binding[] = [
      p.kind === 'running'
        ? { key: 'Enter', label: 'tap', run: tap }
        : { key: 'Enter', label: p.kind === 'done' ? 'try again' : 'start', run: () => void start() },
      // Shift + pad still taps (pads are matched by the character they type)
      ...PAD_CHARS.flatMap((c) => [c, c.toUpperCase()]).map((c): Binding => ({ key: c, label: 'tap', run: tap, hidden: true })),
    ];
    if (p.kind === 'done' && p.ms !== null) b.push({ key: 'y', label: 'use this', run: use });
    if (saved !== undefined) b.push({ key: 'Backspace', label: 'reset to estimate', run: () => updatePrefs({ inputOffsetMs: undefined }) });
    return b;
  });

  useEffect(() => { if (!open) setPhase({ kind: 'idle' }); }, [open]);

  if (!open) return null;
  const estimate = engineIfStarted()?.latencyMs();
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal help" data-panel="calibrate" role="dialog" aria-modal="true" aria-label="Calibrate timing" onClick={(e) => e.stopPropagation()}>
        <header><h2>Calibrate timing</h2><button onClick={close} aria-label="Close">✕</button></header>
        <p>
          Your speakers and keyboard add a small delay, so hits land a little after the beat you hear.
          Press <kbd>⏎</kbd> to start, then tap <kbd>⏎</kbd> or any pad key in time with the clicks. Listen to the first 4, then tap along to the rest.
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
                <button onClick={use}>Use this</button>
              </div>
            )
        )}
        <KeyStrip owner="calibrate" />
      </div>
    </div>
  );
}
