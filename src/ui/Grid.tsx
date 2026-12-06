import { useMemo } from 'react';
import { padDown, padUp } from '../controller';
import { GRID_LABELS } from '../keymap';
import { padLabels } from '../kits';
import { projectKey } from '../harmony';
import { type LitSource, store, updateProject, updateUi, useStore } from '../store';
import type { GridIndex } from '../types';
import { shadeVars } from './palette';

export function Grid({ grid }: { grid: GridIndex }) {
  const project = useStore((s) => s.project);
  const active = useStore((s) => s.ui.activeGrid === grid);
  const lit = useStore((s) => s.ui.litPads);
  const litBy = useStore((s) => s.ui.litBy);
  const selected = useStore((s) => s.ui.selectedPad);
  const hints = useStore((s) => s.ui.hints);
  const showHints = useStore((s) => s.prefs.hints);
  const kit = project.kits.find((k) => k.id === project.gridKits[grid]) ?? project.kits[0];
  const key = projectKey(project);
  const labels = useMemo(() => padLabels(kit, project.chops, key), [kit, project.chops, key.tonic, key.scale]);

  const setKit = (id: string) =>
    updateProject((p) => {
      const gridKits = [...p.gridKits] as [string, string];
      gridKits[grid] = id;
      return { ...p, gridKits };
    });

  const onDrop = (pad: number, e: React.DragEvent) => {
    const chopId = e.dataTransfer.getData('text/airjam-chop');
    if (!chopId || kit.kind !== 'user') return;
    e.preventDefault();
    updateProject((p) => ({
      ...p,
      kits: p.kits.map((k) => (k.id === kit.id && k.kind === 'user' ? { ...k, padChops: k.padChops.map((c, i) => (i === pad ? chopId : c === chopId ? null : c)) } : k)),
    }));
  };

  return (
    <section className={`grid-panel ${active ? 'active' : ''}`} onClick={() => updateUi({ activeGrid: grid })}>
      <header>
        <span className="grid-name"><i className={`led ${active ? 'on' : ''}`} aria-hidden />{grid === 0 ? 'Left grid' : 'Right grid'}</span>
        <select value={kit.id} onChange={(e) => setKit(e.target.value)} aria-label="Bank">
          {project.kits.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
        </select>
      </header>
      <div className="pads">
        {labels.map((label, i) => {
          const key = `${grid}:${i}`;
          const sel = selected?.grid === grid && selected.pad === i;
          const empty = kit.kind === 'user' && !kit.padChops[i];
          const suggested = showHints && hints?.grid === grid && hints.kitId === kit.id && hints.pads.includes(i);
          const isLit = lit.includes(key);
          return (
            <button
              key={i}
              className={`pad ${isLit ? 'lit' : ''} ${sel ? 'selected' : ''} ${empty ? 'empty' : ''} ${suggested ? 'suggested' : ''} kind-${kit.kind}`}
              data-lit={isLit ? ((litBy[key] ?? 'live') === 'live' ? 'live' : 'layer') : undefined}
              onPointerDown={(e) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); padDown(grid, i, e.shiftKey); }}
              onPointerUp={() => padUp(grid, i)}
              onPointerCancel={() => padUp(grid, i)}
              onDragOver={(e) => kit.kind === 'user' && e.preventDefault()}
              onDrop={(e) => onDrop(i, e)}
              tabIndex={-1}
              style={isLit ? layerColor(litBy[key] ?? 'live') : undefined}
            >
              <span className="key">{GRID_LABELS[grid][i]}</span>
              <span className="label">{label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Highlight colours per source (tokens --live, --layer-N in styles.css). */
function layerColor(by: LitSource): React.CSSProperties {
  const [bg, fg] = shadeVars(by);
  return { ['--lit' as string]: bg, ['--lit-fg' as string]: fg };
}

export const selectedKitAndPad = () => {
  const s = store.get();
  const sp = s.ui.selectedPad;
  if (!sp) return null;
  const kit = s.project.kits.find((k) => k.id === s.project.gridKits[sp.grid]);
  return kit ? { kit, pad: sp.pad } : null;
};
