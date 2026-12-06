import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({ get: vi.fn(), set: vi.fn() }));

const { COMMANDS, LEADER_GROUPS, fuzzyScore, searchCommands, whichKey } = await import('./commands');

describe('command registry', () => {
  it('has unique ids and leader sequences', () => {
    const ids = COMMANDS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const seqs = COMMANDS.flatMap((c) => (c.leader ? [c.leader] : []));
    expect(new Set(seqs).size).toBe(seqs.length);
  });

  it('never makes a whole sequence the prefix of another (it would run before you finish typing)', () => {
    const seqs = COMMANDS.flatMap((c) => (c.leader ? [c.leader] : []));
    for (const a of seqs) for (const b of seqs) if (a !== b) expect(b.startsWith(a)).toBe(false);
  });

  it('titles every multi-key group', () => {
    for (const c of COMMANDS) if (c.leader && c.leader.length > 1) expect(LEADER_GROUPS[c.leader[0]]).toBeTruthy();
  });

  it('lists Space Space (play/stop) first in the top-level which-key', () => {
    expect(whichKey('')[0].key).toBe(' ');
  });

  it('which-key shows groups and commands', () => {
    const top = whichKey('');
    expect(top.find((x) => x.key === 'r')?.title).toBe('+record');
    expect(top.find((x) => x.key === 't')?.command?.id).toBe('panel.timeline');
    expect(whichKey('r').find((x) => x.key === 'r')?.command?.id).toBe('record');
  });
});

describe('palette search', () => {
  it('fuzzy matches in order', () => {
    expect(fuzzyScore('xpt', 'export track')).not.toBeNull();
    expect(fuzzyScore('zz', 'export track')).toBeNull();
  });
  it('ranks a word-start match first', () => {
    expect(searchCommands('metro')[0].id).toBe('click');
  });
});
