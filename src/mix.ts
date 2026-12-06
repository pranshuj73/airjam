// Mix settings: project-level send levels, applied to the realtime engine whenever they change.
import { DEFAULT_MIX } from './audio/fx';
import { engineIfStarted } from './controller';
import { store, updateProject } from './store';
import type { GridIndex, Mix } from './types';

export function setSend(kind: keyof Mix, grid: GridIndex, v: number) {
  updateProject((p) => {
    const mix = p.mix ?? DEFAULT_MIX;
    const next = [...mix[kind]] as [number, number];
    next[grid] = Math.min(1, Math.max(0, v));
    return { ...p, mix: { ...mix, [kind]: next } };
  });
}

// Keep the engine in sync: on first start, on project load, and on every slider move.
let applied: { engine: unknown; mix: Mix | undefined } | null = null;
store.subscribe(() => {
  const e = engineIfStarted();
  if (!e) return;
  const mix = store.get().project.mix;
  if (applied && applied.engine === e && applied.mix === mix) return;
  applied = { engine: e, mix };
  e.graph.setMix(mix ?? DEFAULT_MIX);
});
