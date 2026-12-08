// The keyboard state machine (ADR 0013).
//
//   play     pads + direct transport keys. Space opens the leader.
//   leader   Space was pressed: the keys typed since build a sequence (store ui.kb.seq), shown
//            in the which-key popup. A full sequence runs its command; Esc cancels, Backspace
//            steps back. Space Space is play/stop.
//   panel    a panel owns the keyboard (its bindings, see panelKeys.ts). Pads don't play.
//            Space opens the leader, ` plays/stops, Esc goes back to play.
//   palette  the command palette's text box has the keyboard (Palette.tsx handles keys).
//   modal    a popup (help, calibrate, chop editor) sits on top of any mode: Esc closes it.
import { useEffect } from 'react';
import { COMMANDS, isEnabled, leaderMatches, toPlay } from '../commands';
import {
  cycleBank, cycleFocus, cycleLiveParam, padDown, padUp, setRepeatHeld, startAudio, switchGrid, tapTempo,
  toggleArp, togglePlay, toggleRecord, undoLayer,
} from '../controller';
import { padForCode } from '../keymap';
import { store, toast, updateUi } from '../store';
import { handlePanelKey } from './panelKeys';

/** Text fields own the keyboard while focused. Every other control hands it back. */
export const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button', 'file'].includes(t.type));

/** Once a dropdown, slider, checkbox or button has been used, drop its focus so keys work straight away. */
const releaseFocus = (e: Event) => {
  const t = e.target;
  if (!(t instanceof HTMLElement) || t !== document.activeElement || isTyping(t)) return;
  if (e.type === 'click' && t instanceof HTMLSelectElement) return; // the click that opens a dropdown
  t.blur();
};

/**
 * Escape by meaning, not by physical key: with Caps remapped to Escape (xkb caps:escape /
 * caps:swapescape), `code` stays 'CapsLock' while `key` is 'Escape'.
 */
const isEsc = (e: KeyboardEvent) => e.key === 'Escape';

/** Direct keys in PLAY mode (KeyboardEvent.code → action). */
const PLAY_KEYS: Record<string, () => void> = {
  Backquote: () => void togglePlay(),
  Enter: () => void toggleRecord(),
  Tab: switchGrid,
  Minus: () => cycleBank(-1), Equal: () => cycleBank(1), ArrowUp: () => cycleBank(-1), ArrowDown: () => cycleBank(1),
  // ←/→ pick the left/right grid, ↑/↓ then change its instrument (scenes: Space [ / ])
  ArrowLeft: () => updateUi({ activeGrid: 0 }), ArrowRight: () => updateUi({ activeGrid: 1 }),
  Backspace: undoLayer,
  KeyG: cycleFocus, KeyT: () => cycleLiveParam(-1), KeyY: () => cycleLiveParam(1),
  KeyN: () => toggleArp(), KeyB: tapTempo,
};

function openLeader() {
  // pads held when the leader opens would never see their key-up as pad keys
  setRepeatHeld(false);
  updateUi((u) => ({ kb: { mode: 'leader', seq: '', panel: u.kb.panel } }));
}

/** Leave the leader for the mode it was opened from. */
const closeLeader = () => updateUi((u) => ({ kb: { mode: u.kb.panel ? 'panel' : 'play', seq: '', panel: u.kb.panel } }));

function leaderKey(e: KeyboardEvent) {
  e.preventDefault();
  const { seq } = store.get().ui.kb;
  if (isEsc(e)) return closeLeader();
  if (e.code === 'Backspace') return seq ? updateUi((u) => ({ kb: { ...u.kb, seq: seq.slice(0, -1) } })) : closeLeader();
  if (e.key.length !== 1) return; // Shift alone, arrows…
  const next = seq + e.key;
  const exact = COMMANDS.find((c) => c.leader === next);
  if (exact) {
    closeLeader();
    if (isEnabled(exact)) exact.run();
    else toast(`${exact.title}: not available now`);
    return;
  }
  if (leaderMatches(next).length) return updateUi((u) => ({ kb: { ...u.kb, seq: next } }));
  toast(`No command on Space ${[...next].join(' ')}`);
  closeLeader();
}

export function useKeyboard() {
  useEffect(() => {
    const wake = () => void startAudio();
    addEventListener('pointerdown', wake, { once: true });
    addEventListener('keydown', wake, { once: true });

    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const ui = store.get().ui;
      // a popup owns the keyboard: nothing reaches pads or panels underneath
      if (ui.modal) {
        // a text field inside the popup keeps its keys; Enter/Esc hand them back to the popup
        if (isTyping(e.target)) {
          if (e.code === 'Enter' || isEsc(e)) { e.preventDefault(); (e.target as HTMLElement).blur(); }
          return;
        }
        if (isEsc(e)) { e.preventDefault(); updateUi({ modal: null }); return; }
        // the leader still works over help and the chop editor (not over calibration, where every key is a tap)
        if (e.code === 'Space' && ui.modal !== 'calibrate') { e.preventDefault(); updateUi({ modal: null }); openLeader(); return; }
        // the popup's own keys, then the generic focus ring over its controls (panelKeys.ts)
        if (handlePanelKey(ui.modal, e)) { e.preventDefault(); return; }
        if (ui.modal === 'help' || padForCode(e.code)) e.preventDefault();
        return;
      }
      if (ui.kb.mode === 'palette') return; // Palette.tsx handles its own keys
      if (e.code === 'F1') { e.preventDefault(); updateUi({ modal: 'help' }); return; }
      if (isTyping(e.target)) {
        // Enter or Escape finishes typing and gives the keys back
        if (e.code === 'Enter' || isEsc(e)) { e.preventDefault(); (e.target as HTMLElement).blur(); }
        return;
      }
      if (ui.kb.mode === 'leader') return leaderKey(e);
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) openLeader(); return; }

      if (ui.kb.mode === 'panel' && ui.kb.panel) {
        if (isEsc(e)) { e.preventDefault(); toPlay(); return; }
        if (e.code === 'Backquote') { e.preventDefault(); if (!e.repeat) void togglePlay(); return; }
        if (handlePanelKey(ui.kb.panel, e)) { e.preventDefault(); return; }
        if (padForCode(e.code)) e.preventDefault(); // pads don't play while a panel has the keyboard
        return;
      }

      // play mode. Pads first: Shift + pad is an accent, so Shift + / must hit the pad.
      const pad = padForCode(e.code);
      if (pad) { e.preventDefault(); if (!e.repeat) padDown(pad.grid, pad.pad, e.shiftKey); return; }
      if (e.code === 'KeyH') { e.preventDefault(); setRepeatHeld(true); return; }
      if (isEsc(e)) return;
      if (e.repeat) return;
      if (e.code === 'Enter' && e.shiftKey) { e.preventDefault(); void toggleRecord(true); return; }
      const fn = PLAY_KEYS[e.code];
      if (fn) { e.preventDefault(); fn(); }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') setRepeatHeld(false);
      // always release: a pad may have been pressed before the mode changed
      const pad = padForCode(e.code);
      if (pad) padUp(pad.grid, pad.pad);
    };
    // release everything if focus is lost mid-press
    const blur = () => { setRepeatHeld(false); for (const g of [0, 1] as const) for (let i = 0; i < 16; i++) padUp(g, i); };
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    addEventListener('change', releaseFocus);
    addEventListener('click', releaseFocus);
    return () => {
      removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur);
      removeEventListener('change', releaseFocus); removeEventListener('click', releaseFocus);
    };
  }, []);
}
