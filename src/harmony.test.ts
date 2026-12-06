import { describe, expect, it } from 'vitest';
import { FALLBACK_KEY, hintPads, migrateProject, projectKey } from './harmony';
import type { Kit, Project } from './types';

const melodic = (tonic?: string, scale?: string): Kit =>
  ({ id: 'm', kind: 'melodic', name: 'k', instrument: 'keys', mode: 'chord', pads: [], tonic, scale });
const drums: Kit = { id: 'd', kind: 'drums', name: 'd', source: 'synth-808', pads: [] };

describe('projectKey', () => {
  it('uses the project key when set', () => {
    expect(projectKey({ key: { tonic: 'D', scale: 'dorian' }, kits: [melodic('A', 'aeolian')] })).toEqual({ tonic: 'D', scale: 'dorian' });
  });
  it('borrows the first melodic kit key from old projects', () => {
    expect(projectKey({ kits: [drums, melodic('E', 'ionian'), melodic('A', 'aeolian')] })).toEqual({ tonic: 'E', scale: 'ionian' });
  });
  it('falls back to C aeolian', () => {
    expect(projectKey({ kits: [drums, melodic()] })).toEqual(FALLBACK_KEY);
  });
});

describe('migrateProject', () => {
  it('fills in a missing key and leaves an existing one alone', () => {
    const old = { kits: [melodic('G', 'mixolydian')] } as unknown as Project;
    expect(migrateProject(old).key).toEqual({ tonic: 'G', scale: 'mixolydian' });
    const fresh = { key: { tonic: 'C', scale: 'ionian' }, kits: [] } as unknown as Project;
    expect(migrateProject(fresh)).toBe(fresh);
  });
});

describe('hintPads', () => {
  it('after I, lights IV and V pads but not other I pads', () => {
    const pads = hintPads(0); // pad 0 is the I triad
    expect(pads).toContain(4); // IV triad
    expect(pads).toContain(8); // V triad
    expect(pads).not.toContain(3); // Iadd9, same degree
    expect(pads).not.toContain(1); // vi: third-ranked move, not hinted
  });
  it('after V, lights I and vi', () => {
    const pads = hintPads(8);
    expect(pads).toEqual(expect.arrayContaining([0, 1]));
    expect(pads).not.toContain(9); // V7, same degree
  });
  it('is empty for out-of-range pads', () => {
    expect(hintPads(99)).toEqual([]);
  });
});
