// Display helpers for key strips (pure, tested).

/** 'shift+ArrowLeft' → '⇧←' and friends, for display. */
export function keyName(key: string): string {
  const shift = key.startsWith('shift+');
  const name = shift ? key.slice(6) : key;
  const map: Record<string, string> = {
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Enter: '⏎', Backspace: '⌫', Delete: 'Del', Escape: 'Esc', Tab: 'Tab',
  };
  return (shift ? '⇧' : '') + (map[name] ?? name);
}

/** Bindings that share a label are shown once with their keys joined ("h/←"); hidden ones are skipped. */
export function stripItems(bindings: { key: string; label: string; hidden?: boolean; hint?: boolean; display?: string }[]): { keys: string; label: string }[] {
  const out: { keys: string[]; label: string }[] = [];
  for (const b of bindings) {
    if (b.hidden || b.hint === false) continue;
    const name = b.display ?? keyName(b.key);
    const same = out.find((o) => o.label === b.label);
    if (same) same.keys.push(name);
    else out.push({ keys: [name], label: b.label });
  }
  return out.map((o) => ({ keys: o.keys.join('/'), label: o.label }));
}
