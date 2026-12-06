// Project-wide harmony: the one key every melodic kit follows (ADR 0011).
import type { Project, ProjectKey } from './types';

export const TONICS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/** Fallback when a project has no key and no kit to borrow one from. */
export const FALLBACK_KEY: ProjectKey = { tonic: 'C', scale: 'aeolian' };
/** Key for brand-new projects. */
export const NEW_PROJECT_KEY: ProjectKey = { tonic: 'A', scale: 'aeolian' };

/** The project's key. Older projects stored a key per melodic kit: borrow the first one. */
export function projectKey(p: Pick<Project, 'key' | 'kits'>): ProjectKey {
  if (p.key) return p.key;
  for (const k of p.kits) if (k.kind === 'melodic' && k.tonic && k.scale) return { tonic: k.tonic, scale: k.scale };
  return FALLBACK_KEY;
}

/** Fill in fields added after a project was saved, so old projects load. */
export function migrateProject(p: Project): Project {
  return p.key ? p : { ...p, key: projectKey(p) };
}
