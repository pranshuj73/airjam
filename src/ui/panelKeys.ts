// Panel keys: what a panel does with the keyboard while it owns it (panel mode).
import type { PanelId } from '../store';

/** Handle a keydown for the panel that owns the keyboard. True when the key was used. */
export function handlePanelKey(_panel: PanelId, _e: KeyboardEvent): boolean {
  return false;
}
