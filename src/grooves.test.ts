import { describe, expect, it } from 'vitest';
import { GROOVES, grooveLayer, padIndex } from './grooves';
import { defaultKits } from './kits';
import type { Project } from './types';

const project = (kits = defaultKits()): Project => ({
  version: 1, name: 't', bpm: 100, metronome: true, kits, gridKits: [kits[0].id, kits[1].id], scenes: [], samples: [], chops: [],
});

describe('starter grooves', () => {
  it('have unique ids', () => {
    expect(new Set(GROOVES.map((g) => g.id)).size).toBe(GROOVES.length);
  });

  for (const g of GROOVES) {
    describe(g.name, () => {
      it('hits real pads inside the pattern', () => {
        for (const part of g.parts) for (const [pad, steps, len] of part.hits) {
          const i = padIndex(part.kit, pad);
          expect(i).toBeGreaterThanOrEqual(0);
          expect(i).toBeLessThan(16);
          for (const s of steps) {
            expect(Number.isInteger(s)).toBe(true);
            expect(s).toBeGreaterThanOrEqual(0);
            expect(s).toBeLessThan(g.bars * 16);
          }
          expect(new Set(steps).size).toBe(steps.length);
          if (len !== undefined) expect(len).toBeGreaterThan(0);
        }
      });

      it('uses only built-in kits already in a new project', () => {
        const p = project();
        const { layer, addKits } = grooveLayer(g, p, g.bars * 4);
        expect(addKits).toEqual([]);
        expect(layer.events.length).toBeGreaterThan(0);
        for (const ev of layer.events) expect(p.kits.some((k) => k.id === ev.kitId)).toBe(true);
        expect(layer.starter).toBe(g.id);
      });
    });
  }

  it('repeats to fill a longer scene and cuts to a shorter one', () => {
    const g = GROOVES.find((x) => x.bars === 2)!;
    const p = project();
    const one = grooveLayer(g, p, 8).layer.events.length;
    expect(grooveLayer(g, p, 16).layer.events.length).toBe(one * 2);
    const short = grooveLayer(g, p, 4).layer.events;
    expect(short.every((e) => e.time < 4)).toBe(true);
    expect(short.length).toBeLessThan(one);
  });

  it('adds a missing built-in kit instead of failing', () => {
    const kits = defaultKits().filter((k) => k.kind !== 'drums');
    const { layer, addKits } = grooveLayer(GROOVES[0], project(kits), 4);
    expect(addKits).toHaveLength(1);
    expect(layer.events.every((e) => e.kitId === addKits[0].id)).toBe(true);
  });
});
