// The which-key popup: while the leader is open, the keys you can press next.
import { keyLabel, LEADER_GROUPS, whichKey } from '../commands';
import { useStore } from '../store';

export function WhichKey() {
  const kb = useStore((s) => s.ui.kb);
  if (kb.mode !== 'leader') return null;
  const items = whichKey(kb.seq);
  const title = kb.seq ? LEADER_GROUPS[kb.seq] ?? 'more' : 'leader';
  return (
    <div className="which-key" role="dialog" aria-label="Leader keys">
      <header>
        <span className="wk-seq"><kbd>Space</kbd>{[...kb.seq].map((k, i) => <kbd key={i}>{keyLabel(k)}</kbd>)}</span>
        <span className="hint">{title}</span>
        <span className="hint wk-esc">Esc cancel · ⌫ back</span>
      </header>
      <ul>
        {items.map((it) => (
          <li key={it.key} className={it.command ? '' : 'group'}>
            <kbd>{keyLabel(it.key)}</kbd><span>{it.title}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
