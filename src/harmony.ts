// Project-wide harmony: the one key every melodic kit follows (ADR 0011).
import { CHORD_PAD_DEGREES } from './theory';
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

/**
 * Common functional moves between scale degrees (0-based), strongest first:
 * tonic to subdominant/dominant, subdominant to dominant, dominant to tonic, plus the
 * relative-minor/major moves pop music leans on. Degrees work in any mode, so in aeolian
 * 0 -> 3 is i -> iv and 5 -> 3 is VI -> iv.
 */
const NEXT_DEGREES: Record<number, number[]> = {
  0: [3, 4, 5], // I -> IV, V, vi
  1: [4, 0], // ii -> V, I
  2: [5, 3], // iii -> vi, IV
  3: [4, 0, 1], // IV -> V, I, ii
  4: [0, 5], // V -> I, vi
  5: [3, 1, 4], // vi -> IV, ii, V
  6: [0, 2], // vii -> I, iii
};

/** How many of the ranked moves to hint, so only a handful of pads glow. */
const HINT_MOVES = 2;

/** Chord-mode pads that sound good after `pad`. Guidance only: every pad still plays. */
export function hintPads(pad: number): number[] {
  const from = CHORD_PAD_DEGREES[pad];
  if (from === undefined) return [];
  const targets = new Set((NEXT_DEGREES[from] ?? []).slice(0, HINT_MOVES));
  return CHORD_PAD_DEGREES.flatMap((d, i) => (targets.has(d) && i !== pad ? [i] : []));
}
