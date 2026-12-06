// Mix settings: project-level send levels, applied to the realtime engine whenever they change.
import { projectMix } from './audio/fx';
import { DEFAULT_VOCAL_MIX } from './audio/vocalChain';
import { engineIfStarted } from './controller';
import { store, updateProject } from './store';
import type { GridIndex, Mix, VocalMix } from './types';

export function setSend(kind: keyof Mix, grid: GridIndex, v: number) {
  updateProject((p) => {
    const mix = projectMix(p);
    const next = [...mix[kind]] as [number, number];
    next[grid] = Math.min(1, Math.max(0, v));
    return { ...p, mix: { ...mix, [kind]: next } };
  });
}

/** Vocal channel reverb or delay send. */
export function setVocalSend(kind: keyof VocalMix, v: number) {
  updateProject((p) => ({ ...p, vocal: { ...(p.vocal ?? DEFAULT_VOCAL_MIX), [kind]: Math.min(1, Math.max(0, v)) } }));
}

// Keep the engine in sync: on first start, on project load, and on every slider move.
let applied: { engine: unknown; mix: Mix | undefined; vocal: VocalMix | undefined } | null = null;
store.subscribe(() => {
  const e = engineIfStarted();
  if (!e) return;
  const { mix, vocal } = store.get().project;
  if (applied && applied.engine === e && applied.mix === mix && applied.vocal === vocal) return;
  applied = { engine: e, mix, vocal };
  e.graph.setMix(projectMix({ mix }));
  e.graph.vocal.setSends(vocal ?? DEFAULT_VOCAL_MIX);
});
