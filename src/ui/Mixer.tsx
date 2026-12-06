// Mix panel: per-grid reverb/delay sends and the sidechain depth.
// Keyboard: hjkl moves a cursor over the cells, -/= adjust (_/+ coarse), 0–9 set 0–90%, M full.
import { useState } from 'react';
import { DEFAULT_SIDECHAIN } from '../audio/engine';
import { projectMix } from '../audio/fx';
import { setSidechain } from '../controller';
import { setSend } from '../mix';
import { store, useStore } from '../store';
import type { GridIndex, Mix } from '../types';
import { usePanelKeys, type Binding } from './panelKeys';
import './lists.css';

type Row = { kind: keyof Mix | 'sidechain'; label: string; title: string };
const ROWS: Row[] = [
  { kind: 'reverb', label: 'Reverb', title: 'Room sound behind the grid' },
  { kind: 'delay', label: 'Delay', title: 'Echoes locked to the tempo (dotted eighth)' },
  { kind: 'sidechain', label: 'Sidechain', title: 'How hard kick pads duck the other grid (one setting for both)' },
];

const FINE = 0.05, COARSE = 0.2;

function value(row: Row, g: GridIndex): number {
  const p = store.get().project;
  return row.kind === 'sidechain' ? p.sidechain ?? DEFAULT_SIDECHAIN : projectMix(p)[row.kind][g];
}

function set(row: Row, g: GridIndex, v: number) {
  const x = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
  if (row.kind === 'sidechain') setSidechain(x); else setSend(row.kind, g, x);
}

export function Mixer() {
  const mix = useStore((s) => projectMix(s.project));
  const sidechain = useStore((s) => s.project.sidechain ?? DEFAULT_SIDECHAIN);
  const [cur, setCur] = useState<{ r: number; g: GridIndex }>({ r: 0, g: 0 });
  const row = ROWS[cur.r];

  const nudge = (d: number) => set(row, cur.g, value(row, cur.g) + d);
  const moveRow = (d: number) => setCur((c) => ({ ...c, r: Math.max(0, Math.min(ROWS.length - 1, c.r + d)) }));
  const moveCol = (g: GridIndex) => setCur((c) => ({ ...c, g }));

  usePanelKeys('mix', (): Binding[] => [
    { key: 'j', label: 'down', group: 'move', run: () => moveRow(1), repeat: true },
    { key: 'k', label: 'up', group: 'move', run: () => moveRow(-1), repeat: true },
    { key: 'h', label: 'left grid', group: 'move', run: () => moveCol(0) },
    { key: 'l', label: 'right grid', group: 'move', run: () => moveCol(1) },
    { key: 'ArrowDown', label: 'down', group: 'move', run: () => moveRow(1), repeat: true },
    { key: 'ArrowUp', label: 'up', group: 'move', run: () => moveRow(-1), repeat: true },
    { key: 'ArrowLeft', label: 'left grid', group: 'move', run: () => moveCol(0) },
    { key: 'ArrowRight', label: 'right grid', group: 'move', run: () => moveCol(1) },
    { key: '=', label: 'more', group: 'level', run: () => nudge(FINE), repeat: true },
    { key: '-', label: 'less', group: 'level', run: () => nudge(-FINE), repeat: true },
    { key: '+', label: 'more ×4', group: 'level', run: () => nudge(COARSE), repeat: true },
    { key: '_', label: 'less ×4', group: 'level', run: () => nudge(-COARSE), repeat: true },
    { key: 'M', label: 'full', group: 'level', run: () => set(row, cur.g, 1) },
    ...Array.from({ length: 10 }, (_, d): Binding => ({
      key: String(d), label: d === 0 ? 'off' : `${d * 10}%`, group: 'set', run: () => set(row, cur.g, d / 10),
    })),
  ]);

  const cell = (r: number, g: GridIndex) => `kb-cell ${cur.r === r && (ROWS[r].kind === 'sidechain' || cur.g === g) ? 'cursor' : ''}`;

  return (
    <section className="panel mixer" data-panel="mix">
      <h2>Mix</h2>
      <div className="mixer-grid">
        <span />
        <span className="hint">Left grid</span>
        <span className="hint">Right grid</span>
        {ROWS.slice(0, 2).map((r, ri) => [
          <span key={r.kind} title={r.title}>{r.label}</span>,
          ...([0, 1] as GridIndex[]).map((g) => (
            <input
              key={`${r.kind}${g}`} className={cell(ri, g)} type="range" min={0} max={1} step={0.01}
              value={mix[r.kind as keyof Mix][g]}
              onChange={(e) => setSend(r.kind as keyof Mix, g, +e.target.value)}
              onFocus={() => setCur({ r: ri, g })}
              aria-label={`${r.label} send, ${g === 0 ? 'left' : 'right'} grid`}
            />
          )),
        ])}
        <span title={ROWS[2].title}>Sidechain</span>
        <input
          className={cell(2, 0)} style={{ gridColumn: 'span 2' }} type="range" min={0} max={1} step={0.01} value={sidechain}
          onChange={(e) => setSidechain(+e.target.value)} onFocus={() => setCur((c) => ({ ...c, r: 2 }))}
          aria-label="Sidechain depth"
        />
      </div>
      <p className="hint">
        {row.label}{row.kind !== 'sidechain' && ` · ${cur.g === 0 ? 'left' : 'right'} grid`}: {Math.round(value(row, cur.g) * 100)}%
        {' · '}The master output is limited, so loud layers never clip.
      </p>
    </section>
  );
}
