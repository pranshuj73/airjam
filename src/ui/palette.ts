// Colours come from the tokens on :root in styles.css; components never hard-code them.
// CSS uses var(--token) directly; canvas drawing resolves a token with color().
import type { LitSource } from '../store';

/** Resolve a CSS colour token (e.g. '--layer-1') for canvas drawing. */
export function color(token: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim() || '#fff';
}

/** Number of recorded-layer shades (tokens --layer-1 … --layer-N, each with a -fg pair). */
export const LAYER_SHADE_COUNT = 6;

/** Token names [fill, text on fill] for a highlight source: a live press / the layer being recorded, or a recorded layer's index. */
export function shadeTokens(by: LitSource): [string, string] {
  if (by === 'live') return ['--live', '--live-fg'];
  const n = (by % LAYER_SHADE_COUNT) + 1;
  return [`--layer-${n}`, `--layer-${n}-fg`];
}

/** CSS values (var(...)) for a highlight source. */
export const shadeVars = (by: LitSource): [string, string] => shadeTokens(by).map((t) => `var(${t})`) as [string, string];
