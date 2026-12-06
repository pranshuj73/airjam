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

export const CONTROL_KEYS = {
  Tab: 'switch active grid',
  Minus: 'previous bank (kit) on active grid',
  Equal: 'next bank (kit) on active grid',
  Space: 'play / stop',
  Enter: 'record a new layer / stop recording',
  Backspace: 'undo last layer',
  ArrowUp: 'previous bank (kit) on active grid',
  ArrowDown: 'next bank (kit) on active grid',
  ArrowLeft: 'queue previous scene',
  ArrowRight: 'queue next scene',
  KeyG: 'cycle gesture focus (master → grid → layers)',
  KeyT: 'previous live parameter (one-hand mode)',
  KeyY: 'next live parameter (one-hand mode)',
  KeyN: 'arpeggiator on/off for the active grid\'s melodic kit',
  KeyH: 'hold with pads: note repeat at the repeat rate',
  KeyB: 'tap tempo',
} as const;

export const CONTROL_LABELS: Record<keyof typeof CONTROL_KEYS, string> = {
  Tab: 'Tab', Minus: '-', Equal: '=', Space: 'Space', Enter: 'Enter', Backspace: '⌫', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', KeyG: 'G', KeyT: 'T', KeyY: 'Y', KeyN: 'N', KeyH: 'H', KeyB: 'B',
};
