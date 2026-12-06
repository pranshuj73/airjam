// Keyboard help (F1, Space ?): rendered from the command registry, all on one screen.
// / filters it (type, then Enter or Esc to stop typing); Esc closes.
import { useRef, useState } from 'react';
import { type Command, COMMANDS, keyLabel, LEADER_GROUPS, PANEL_LEADER, PANEL_TITLES } from '../commands';
import { GRID_LABELS } from '../keymap';
import { SIDE_PANELS, updateUi, useStore } from '../store';
import { KeyStrip } from './KeyStrip';
import { GENERIC_HINT, usePanelKeys } from './panelKeys';

/** Does a command match the help filter (title, group or keys)? */
export const helpMatch = (c: Pick<Command, 'title' | 'group' | 'leader' | 'key'>, q: string) => {
  const t = q.trim().toLowerCase();
  return !t || [c.title, c.group, c.leader ?? '', c.key ?? ''].some((s) => s.toLowerCase().includes(t));
};

/** "1 2 3 4 / Q W E R / …": a grid's key labels, one 4-key row at a time. */
const gridKeys = (labels: string[]) => [0, 4, 8, 12].map((i) => labels.slice(i, i + 4).join(' ')).join(' / ');

const Seq = ({ seq }: { seq: string }) => <span className="seq"><kbd>Space</kbd>{[...seq].map((k, i) => <kbd key={i}>{keyLabel(k)}</kbd>)}</span>;

const PLAY_EXTRAS: [string, string][] = [
  ['Shift + pad', 'accent (louder, recorded as an accent)'],
  ['hold H + pad', 'note repeat at the repeat rate'],
  ['Esc', 'back to the pads / close a popup'],
];

export function HelpModal() {
  const open = useStore((s) => s.ui.modal === 'help');
  const [query, setQuery] = useState('');
  const filter = useRef<HTMLInputElement>(null);
  usePanelKeys('help', () => [
    { key: '/', label: 'filter', run: () => filter.current?.focus() },
    ...(query ? [{ key: 'Backspace', label: 'clear filter', run: () => setQuery('') }] : []),
  ]);
  if (!open) return null;
  const close = () => { setQuery(''); updateUi({ modal: null }); };
  const cmds = COMMANDS.filter((c) => helpMatch(c, query));
  const direct = cmds.filter((c) => c.key);
  const top = cmds.filter((c) => c.leader && c.leader.length === 1);
  const groups = Object.entries(LEADER_GROUPS)
    .map(([k, title]) => ({ k, title, cmds: cmds.filter((c) => c.leader?.length && c.leader.length > 1 && c.leader[0] === k) }))
    .filter((g) => g.cmds.length);
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal help" data-panel="help" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={(e) => e.stopPropagation()}>
        <header><h2>Keyboard · Space is the leader</h2><button onClick={close} aria-label="Close">✕</button></header>
        <input ref={filter} className="help-filter" value={query} placeholder="Filter (press /)" aria-label="Filter shortcuts" onChange={(e) => setQuery(e.target.value)} />
        <div className="help-cols">
          <section>
            <h3>Pads (play mode)</h3>
            <dl className="keys">
              <div><dt><kbd>{gridKeys(GRID_LABELS[0])}</kbd></dt><dd>left grid</dd></div>
              <div><dt><kbd>{gridKeys(GRID_LABELS[1])}</kbd></dt><dd>right grid</dd></div>
            </dl>
          </section>
          <section>
            <h3>Direct keys (play mode)</h3>
            <dl className="keys">
              {direct.map((c) => <div key={c.id}><dt><kbd>{c.key}</kbd></dt><dd>{c.title}</dd></div>)}
              {PLAY_EXTRAS.map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}
            </dl>
          </section>
          <section>
            <h3>Leader</h3>
            <dl className="keys">
              {top.map((c) => <div key={c.id}><dt><Seq seq={c.leader!} /></dt><dd>{c.title}</dd></div>)}
            </dl>
          </section>
          {groups.map((g) => (
            <section key={g.k}>
              <h3><Seq seq={g.k} /> {g.title}</h3>
              <dl className="keys">
                {g.cmds.map((c) => <div key={c.id}><dt><kbd>{keyLabel(c.leader![1])}</kbd>{c.leader!.slice(2) && <kbd>{c.leader!.slice(2)}</kbd>}</dt><dd>{c.title}</dd></div>)}
              </dl>
            </section>
          ))}
          <section>
            <h3>In a panel</h3>
            <p className="hint">Space {[...SIDE_PANELS, 'timeline' as const].map((p) => `${PANEL_LEADER[p]} ${PANEL_TITLES[p].toLowerCase()}`).join(' · ')} gives that panel the keyboard. {GENERIC_HINT} · H/L ×10 · g/G first/last · Esc back to the pads. Space and ` still work.</p>
          </section>
          <section>
            <h3>In a popup</h3>
            <p className="hint">The chop editor (Space c) and calibration (Space r k) list their keys along the bottom. Esc closes a popup; Space closes it and opens the leader (not in calibration, where pad keys are taps).</p>
          </section>
        </div>
        <KeyStrip owner="help" />
      </div>
    </div>
  );
}
