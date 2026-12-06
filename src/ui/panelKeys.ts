// Panel keys: what a panel does with the keyboard while it owns it (panel mode, ADR 0013).
//
// API for panels
// --------------
//   usePanelKeys('timeline', () => [
//     { key: 'h', label: 'step left', group: 'move', run: () => moveCursor(-1), repeat: true },
//     { key: 'x', label: 'delete hit', run: deleteHit },
//     { key: 'shift+ArrowLeft', label: 'nudge earlier', run: () => nudge(-1) },
//   ]);
//
// - Call it in the panel component. The function is read on every key press, so bindings
//   may close over the latest props/state.
// - `key` matches KeyboardEvent.key. A single character is matched exactly, so 'H' means
//   Shift+h and 'G' means Shift+g. Named keys ('ArrowLeft', 'Enter', 'Delete') may take
//   'shift+' (only Shift is supported: Ctrl/Alt/Meta never reach panels).
// - `repeat: true` lets a held key auto-repeat; otherwise repeats are ignored.
// - A panel's own bindings win over the generic focus ring below, key by key.
// - Reserved everywhere (never delivered to panels): Space (leader), ` (play/stop),
//   Esc (back to PLAY), F1 (help). Pad keys are silent in panel mode unless bound here.
// - `group`/`label` feed the which-key strip in the status line and the help popup.
//   `display` shows a pair as one entry ('h/l'); `hint: false` keeps a key out of the strip.
//
// Popups own keys the same way: call usePanelKeys('chopEditor' | 'calibrate' | 'help', …) in the
// popup and put data-panel="<ModalId>" on its dialog root. While the popup is open its bindings
// (then the generic ring) get every key except Esc (close) and Space (leader; not in calibrate).
// Show them inside the popup with <KeyStrip owner="…" /> (the status line sits under the scrim).
//
// The generic focus ring makes any panel usable before it has its own bindings: the panel's
// root carries data-panel="<PanelId>", and j/k (↓/↑) move between its controls (buttons,
// inputs, selects, [data-focusable]), h/l (←/→) adjust the focused one (slider step, select
// option, number, checkbox), H/L adjust ×10, Enter or x activates it (click, toggle, edit a
// text field), g/G jump to the first/last control.
import { useEffect, useRef } from 'react';
import { store, type PanelId, type UiState } from '../store';

/** A popup that can own the keyboard. */
export type ModalId = NonNullable<UiState['modal']>;
/** Anything that can own the keyboard: a panel or a popup. */
export type KeyOwner = PanelId | ModalId;

export interface Binding {
  key: string;
  label: string;
  group?: string;
  run(): void;
  repeat?: boolean;
  /** key text in the status-line strip when it isn't `key` itself (e.g. 'h/l' for a pair) */
  display?: string;
  /** false: left out of the status-line strip (e.g. the second key of a pair); still works */
  hint?: boolean;
  /** handled but not listed in key strips (e.g. 32 pad keys that all do the same thing) */
  hidden?: boolean;
}

const providers = new Map<KeyOwner, () => Binding[]>();

/** Register the keys a panel handles while it owns the keyboard. */
export function usePanelKeys(panel: KeyOwner, bindings: () => Binding[]) {
  const ref = useRef(bindings);
  ref.current = bindings;
  useEffect(() => {
    const get = () => ref.current();
    providers.set(panel, get);
    return () => { if (providers.get(panel) === get) providers.delete(panel); };
  }, [panel]);
}

/** Does keydown `e` match a binding key like 'x', 'H', 'ArrowLeft' or 'shift+ArrowLeft'? */
export function matchKey(e: Pick<KeyboardEvent, 'key' | 'shiftKey'>, key: string): boolean {
  const shift = key.startsWith('shift+');
  const name = shift ? key.slice(6) : key;
  if (name.length === 1) return e.key === name;
  return e.key === name && e.shiftKey === shift;
}

// ---------- the generic focus ring ----------

const cursor = new Map<KeyOwner, number>();
const FOCUSABLE = 'button, input:not([type="file"]):not([type="hidden"]), select, [data-focusable]';

const panelRoot = (panel: KeyOwner) => document.querySelector<HTMLElement>(`[data-panel="${panel}"]`);

function controls(panel: KeyOwner): HTMLElement[] {
  const root = panelRoot(panel);
  if (!root) return [];
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !(el as HTMLButtonElement).disabled && !el.hidden && el.getClientRects().length > 0,
  );
}

function current(panel: KeyOwner): HTMLElement | null {
  const list = controls(panel);
  if (!list.length) return null;
  const i = Math.min(cursor.get(panel) ?? 0, list.length - 1);
  return list[i];
}

function move(panel: KeyOwner, to: number | ((i: number, n: number) => number)) {
  const n = controls(panel).length;
  if (!n) return;
  const i = Math.min(cursor.get(panel) ?? 0, n - 1);
  cursor.set(panel, Math.max(0, Math.min(n - 1, typeof to === 'number' ? to : to(i, n))));
  markFocus();
}

/** Set a React-controlled input's value and fire the events React listens for. */
function setValue(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function adjust(panel: KeyOwner, dir: 1 | -1, big: boolean) {
  const el = current(panel);
  if (!el) return;
  if (el instanceof HTMLSelectElement) {
    const opts = [...el.options];
    let i = el.selectedIndex;
    do i += dir; while (i >= 0 && i < opts.length && opts[i].disabled);
    if (i >= 0 && i < opts.length) setValue(el, opts[i].value);
  } else if (el instanceof HTMLInputElement && (el.type === 'range' || el.type === 'number')) {
    const step = Number(el.step) || 1;
    const min = el.min === '' ? -Infinity : Number(el.min);
    const max = el.max === '' ? Infinity : Number(el.max);
    const v = Math.min(max, Math.max(min, Number(el.value) + dir * step * (big ? 10 : 1)));
    setValue(el, String(Math.round(v / step) * step));
  } else if (el instanceof HTMLInputElement && el.type === 'checkbox') {
    if (el.checked !== dir > 0) el.click();
  }
}

function activate(panel: KeyOwner) {
  const el = current(panel);
  if (!el) return;
  if (el instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button'].includes(el.type)) {
    el.focus(); el.select(); // edit; Enter or Esc gives the keys back
  } else if (el instanceof HTMLSelectElement) {
    adjust(panel, 1, false);
  } else {
    el.click();
  }
  markFocus();
}

const GENERIC = (panel: KeyOwner): Binding[] => [
  { key: 'j', label: 'next control', group: 'focus', run: () => move(panel, (i) => i + 1), repeat: true },
  { key: 'ArrowDown', label: 'next control', group: 'focus', run: () => move(panel, (i) => i + 1), repeat: true },
  { key: 'k', label: 'previous control', group: 'focus', run: () => move(panel, (i) => i - 1), repeat: true },
  { key: 'ArrowUp', label: 'previous control', group: 'focus', run: () => move(panel, (i) => i - 1), repeat: true },
  { key: 'g', label: 'first control', group: 'focus', run: () => move(panel, 0) },
  { key: 'G', label: 'last control', group: 'focus', run: () => move(panel, (_, n) => n - 1) },
  { key: 'h', label: 'decrease / previous option', group: 'adjust', run: () => adjust(panel, -1, false), repeat: true },
  { key: 'ArrowLeft', label: 'decrease', group: 'adjust', run: () => adjust(panel, -1, false), repeat: true },
  { key: 'l', label: 'increase / next option', group: 'adjust', run: () => adjust(panel, 1, false), repeat: true },
  { key: 'ArrowRight', label: 'increase', group: 'adjust', run: () => adjust(panel, 1, false), repeat: true },
  { key: 'H', label: 'decrease ×10', group: 'adjust', run: () => adjust(panel, -1, true), repeat: true },
  { key: 'L', label: 'increase ×10', group: 'adjust', run: () => adjust(panel, 1, true), repeat: true },
  { key: 'Enter', label: 'activate / edit', group: 'adjust', run: () => activate(panel) },
  { key: 'x', label: 'activate', group: 'adjust', run: () => activate(panel) },
];

/** Generic focus-ring keys, summarised for the status line. */
export const GENERIC_HINT = 'j/k move · h/l adjust · ⏎ activate';

/** The panel's own bindings, then the generic focus ring. */
export function panelBindings(panel: KeyOwner): Binding[] {
  return [...(providers.get(panel)?.() ?? []), ...GENERIC(panel)];
}

/** The panel's own bindings only (for the status-line strip). */
export const ownBindings = (panel: KeyOwner): Binding[] => providers.get(panel)?.() ?? [];

/** Handle a keydown for the panel that owns the keyboard. True when the key was used. */
export function handlePanelKey(panel: KeyOwner, e: KeyboardEvent): boolean {
  const b = panelBindings(panel).find((x) => matchKey(e, x.key));
  if (!b) return false;
  if (!e.repeat || b.repeat) b.run();
  return true;
}

// Keep the focus marker on the panel's current control (React re-renders may replace nodes).
let raf = 0;
export function markFocus() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    for (const el of document.querySelectorAll('[data-kb-focus]')) el.removeAttribute('data-kb-focus');
    const { kb, modal } = store.get().ui;
    // the panel that owns (or will get back) the keyboard gets the focus outline; an open popup owns it outright
    for (const el of document.querySelectorAll<HTMLElement>('[data-panel]')) {
      el.toggleAttribute('data-kb-active', modal ? el.dataset.panel === modal : el.dataset.panel === kb.panel && kb.mode !== 'play');
    }
    if (modal) { current(modal)?.setAttribute('data-kb-focus', ''); return; }
    if (kb.mode !== 'panel' || !kb.panel) return;
    current(kb.panel)?.setAttribute('data-kb-focus', '');
  });
}
if (typeof window !== 'undefined') store.subscribe(markFocus);
