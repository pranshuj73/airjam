import { describe, expect, it } from 'vitest';
import { Chord, Note } from 'tonal';
import { driveCurve, GUITAR_TOP, guitarRoot, guitarVoicing, ksString, MUD_LINE, powerChord, strumMix, strumOffsets } from './audio/guitar';
import { chordSet } from './theory';
import { kitSignature, melodicContent, melodicKit } from './kits';

/** Small seeded PRNG so renders are reproducible. */
function seeded(seed = 1) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

const peak = (a: Float32Array) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const finite = (a: Float32Array) => a.every((x) => Number.isFinite(x));

describe('guitar voicing', () => {
  it('roots every shape between E2 and D#3', () => {
    for (let pc = 0; pc < 12; pc++) {
      const r = guitarRoot(pc);
      expect(r).toBeGreaterThanOrEqual(40);
      expect(r).toBeLessThanOrEqual(51);
      expect(r % 12).toBe(pc);
    }
  });

  it('plays every chord tone, at most six strings, within reach', () => {
    for (const [tonic, scale] of [['C', 'ionian'], ['A', 'aeolian'], ['F#', 'dorian'], ['Eb', 'mixolydian']]) {
      for (const c of chordSet(tonic, scale)) {
        const v = guitarVoicing(c.symbol);
        expect(v.length).toBeGreaterThanOrEqual(3);
        expect(v.length).toBeLessThanOrEqual(6);
        expect(Math.max(...v)).toBeLessThanOrEqual(GUITAR_TOP);
        expect([...v].sort((a, b) => a - b)).toEqual(v);
        const pcs = new Set(v.map((m) => m % 12));
        for (const n of Chord.get(c.symbol).notes) expect(pcs.has(Note.chroma(n)!)).toBe(true);
      }
    }
  });

  it('keeps thirds and close intervals out of the mud', () => {
    for (const c of chordSet('E', 'aeolian')) {
      const v = guitarVoicing(c.symbol);
      const root = v[0];
      for (const m of v) if (m < MUD_LINE) expect([0, 7, 12]).toContain(m - root);
    }
  });

  it('builds root-fifth-octave power chords', () => {
    expect(powerChord(4)).toEqual([40, 47, 52]); // E5
    expect(powerChord(9)).toEqual([45, 52, 57]); // A5
    expect(powerChord(3)).toEqual([51, 58, 63]); // Eb5 stays on the low strings
  });
});

describe('strum', () => {
  it('starts each string a little later, low to high, over a natural spread', () => {
    const o = strumOffsets(6, 0.014);
    expect(o[0]).toBe(0);
    for (let i = 1; i < o.length; i++) expect(o[i]).toBeGreaterThan(o[i - 1]);
    expect(o[5]).toBeGreaterThan(0.04); // whole strum ~50–90 ms
    expect(o[5]).toBeLessThan(0.1);
  });

  it('puts the later strings in later', () => {
    const mix = strumMix([40, 47, 52, 56, 59, 64], 8000, 0.3, 'clean', {}, seeded());
    const firstNonZero = mix.findIndex((x) => x !== 0);
    expect(firstNonZero).toBeLessThan(5);
  });
});

describe('rendered strings stay sane', () => {
  it('a single string is finite and within ±1', () => {
    const s = ksString(44100, 82.4, 1, 0.998, 0.6, seeded(3));
    expect(finite(s)).toBe(true);
    expect(peak(s)).toBeLessThanOrEqual(1);
    expect(peak(s)).toBeGreaterThan(0.05);
  });

  for (const tone of ['clean', 'crunch', 'lead'] as const) {
    for (const palmMute of [false, true]) {
      it(`a full ${tone} chord${palmMute ? ' (palm muted)' : ''} is finite and within ±1 into the amp`, () => {
        const mix = strumMix(guitarVoicing('Am7'), 22050, 1.5, tone, { palmMute }, seeded(7));
        expect(finite(mix)).toBe(true);
        expect(peak(mix)).toBeLessThanOrEqual(1);
      });
    }
  }

  it('palm muting dies away much sooner', () => {
    const energy = (a: Float32Array, from: number) => a.slice(from).reduce((t, x) => t + x * x, 0);
    const open = strumMix(powerChord(4), 22050, 1, 'crunch', {}, seeded(9));
    const muted = strumMix(powerChord(4), 22050, 1, 'crunch', { palmMute: true }, seeded(9));
    expect(energy(muted, 11025)).toBeLessThan(energy(open, 11025) * 0.05);
  });

  it('the drive curve never leaves ±1 (and so neither does the amp before its EQ)', () => {
    for (const k of [1.6, 5, 9]) {
      const c = driveCurve(k);
      expect(peak(c)).toBeLessThanOrEqual(1 + 1e-6);
      expect(c[0]).toBeCloseTo(-1);
      expect(c[c.length - 1]).toBeCloseTo(1);
    }
  });
});

describe('guitar kits', () => {
  const key = { tonic: 'A', scale: 'aeolian' };

  it('power chord pads keep their scale degree and play root-fifth-octave', () => {
    const kit = { ...melodicKit('guitar-crunch', 'Crunch'), guitar: { power: true } };
    const pads = melodicContent(kit, key);
    const chords = chordSet('A', 'aeolian');
    pads.forEach((p, i) => {
      expect(p.notes).toHaveLength(3);
      expect(p.notes[1] - p.notes[0]).toBe(7);
      expect(p.notes[2] - p.notes[0]).toBe(12);
      expect(p.notes[0] % 12).toBe(Note.chroma(Chord.get(chords[i].symbol).tonic!)!);
      expect(p.label).toMatch(/^[IV]+5↑?$/);
    });
    expect(pads[0].label).toBe('I5');
    expect(pads[3].notes[0]).toBe(pads[0].notes[0] + 12);
  });

  it('palm mute and power chords re-render the kit', () => {
    const kit = melodicKit('guitar', 'Clean');
    const base = kitSignature(kit, [], key);
    expect(kitSignature({ ...kit, guitar: { palmMute: true } }, [], key)).not.toBe(base);
    expect(kitSignature({ ...kit, guitar: { power: true } }, [], key)).not.toBe(base);
  });
});
