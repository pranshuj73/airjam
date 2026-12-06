import type { GridIndex } from './types';

// Two 4x4 grids (#5), matched by physical key (KeyboardEvent.code), so they work on any layout.
export const GRID_CODES: [string[], string[]] = [
  ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyZ', 'KeyX', 'KeyC', 'KeyV'],
  ['Digit7', 'Digit8', 'Digit9', 'Digit0', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'KeyM', 'Comma', 'Period', 'Slash'],
];

export const GRID_LABELS: [string[], string[]] = [
  ['1', '2', '3', '4', 'Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F', 'Z', 'X', 'C', 'V'],
  ['7', '8', '9', '0', 'U', 'I', 'O', 'P', 'J', 'K', 'L', ';', 'M', ',', '.', '/'],
];

export function padForCode(code: string): { grid: GridIndex; pad: number } | null {
  for (const g of [0, 1] as const) {
    const i = GRID_CODES[g].indexOf(code);
    if (i >= 0) return { grid: g, pad: i };
  }
  return null;
}

// Every other key lives in the command registry (src/commands.ts) and the keyboard state
// machine (src/ui/keyboard.ts).
