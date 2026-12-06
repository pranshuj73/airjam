// The command palette (Space :): fuzzy-search every command and run it.
import { useEffect, useRef, useState } from 'react';
import { type Command, isEnabled, keyLabel, searchCommands } from '../commands';
import { toast, updateUi, useStore } from '../store';

const MAX = 12; // results on show: the list never scrolls

/** Close the palette, back to the panel it was opened from (or PLAY). */
const close = () => updateUi((u) => ({ kb: { mode: u.kb.panel ? 'panel' : 'play', seq: '', panel: u.kb.panel } }));

export function Palette() {
  const open = useStore((s) => s.ui.kb.mode === 'palette');
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery(''); setSel(0);
    input.current?.focus();
  }, [open]);

  if (!open) return null;
  const all = searchCommands(query);
  const results = all.slice(0, MAX);

  const run = (c: Command | undefined) => {
    if (!c) return;
    close();
    if (isEnabled(c)) c.run();
    else toast(`${c.title}: not available now`);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key;
    const down = k === 'ArrowDown' || (e.ctrlKey && (k === 'n' || k === 'j')) || (k === 'Tab' && !e.shiftKey);
    const up = k === 'ArrowUp' || (e.ctrlKey && (k === 'p' || k === 'k')) || (k === 'Tab' && e.shiftKey);
    if (down || up) { e.preventDefault(); setSel((i) => (i + (down ? 1 : -1) + results.length) % Math.max(1, results.length)); return; }
    if (k === 'Enter') { e.preventDefault(); run(results[sel]); return; }
    if (k === 'Escape') { e.preventDefault(); close(); }
    e.stopPropagation();
  };

  return (
    <div className="modal-backdrop palette-backdrop" onClick={close}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette" onClick={(e) => e.stopPropagation()}>
        <input
          ref={input} value={query} placeholder="Run a command…" aria-label="Command"
          onChange={(e) => { setQuery(e.target.value); setSel(0); }} onKeyDown={onKey}
        />
        <ul>
          {results.map((c, i) => (
            <li key={c.id} className={`${i === sel ? 'sel' : ''} ${isEnabled(c) ? '' : 'off'}`} onMouseEnter={() => setSel(i)} onClick={() => run(c)}>
              <span className="p-title">{c.title}</span>
              <span className="p-group">{c.group}</span>
              <span className="p-keys">
                {c.leader !== undefined && <span><kbd>Space</kbd>{[...c.leader].map((k, j) => <kbd key={j}>{keyLabel(k)}</kbd>)}</span>}
                {c.key && <kbd>{c.key}</kbd>}
              </span>
            </li>
          ))}
          {!results.length && <li className="off">No command matches “{query}”</li>}
        </ul>
        {all.length > MAX && <p className="hint">{all.length - MAX} more: keep typing to narrow it down</p>}
      </div>
    </div>
  );
}
