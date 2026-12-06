import { projectMix } from '../audio/fx';
import { setSend } from '../mix';
import { useStore } from '../store';
import type { GridIndex, Mix } from '../types';

const ROWS: { kind: keyof Mix; label: string; title: string }[] = [
  { kind: 'reverb', label: 'Reverb', title: 'Room sound behind the grid' },
  { kind: 'delay', label: 'Delay', title: 'Echoes locked to the tempo (dotted eighth)' },
];

/** Per-grid reverb/delay sends. The master output is limited, so it never clips. */
export function Mixer() {
  const mix = useStore((s) => projectMix(s.project));
  return (
    <section className="panel mixer" data-panel="mix">
      <h2>Mix</h2>
      <div className="mixer-grid">
        <span />
        <span className="hint">Left grid</span>
        <span className="hint">Right grid</span>
        {ROWS.map((r) => [
          <span key={r.kind} title={r.title}>{r.label}</span>,
          ...([0, 1] as GridIndex[]).map((g) => (
            <input
              key={`${r.kind}${g}`} type="range" min={0} max={1} step={0.01} value={mix[r.kind][g]}
              onChange={(e) => setSend(r.kind, g, +e.target.value)}
              aria-label={`${r.label} send, ${g === 0 ? 'left' : 'right'} grid`}
            />
          )),
        ])}
      </div>
      <p className="hint">The master output is limited, so loud layers never clip.</p>
    </section>
  );
}
