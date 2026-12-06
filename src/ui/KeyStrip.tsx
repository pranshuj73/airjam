// Which-key strip inside a popup: the keys its owner handles right now. Popups sit above the
// status line's scrim, so they show their own strip (panelKeys.ts).
import './modals.css';
import { useStore } from '../store';
import { stripItems } from './keyLabels';
import { type KeyOwner, ownBindings } from './panelKeys';

export function KeyStrip({ owner, extra = [] }: { owner: KeyOwner; extra?: [string, string][] }) {
  // re-render on any store change: bindings may depend on state
  useStore((s) => s);
  const items = stripItems(ownBindings(owner));
  return (
    <p className="key-strip" aria-label="Keys">
      {items.map((i) => <span key={i.label}><kbd>{i.keys}</kbd> {i.label}</span>)}
      {extra.map(([k, v]) => <span key={k}><kbd>{k}</kbd> {v}</span>)}
      <span><kbd>Esc</kbd> close</span>
    </p>
  );
}
