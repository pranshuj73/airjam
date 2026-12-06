// Domain types. Vocabulary follows GLOSSARY.md.

export type GridIndex = 0 | 1;
export type TriggerMode = 'oneshot' | 'hold';

export interface PadSettings {
  gain: number; // 0..1.5
  pitch: number; // semitones
  pan: number; // -1..1
  mode: TriggerMode;
  choke: number | null; // choke group id
  /** hitting this pad ducks the other grid (sidechain pump) */
  sidechain?: boolean;
}

export type InstrumentId = 'keys' | 'pad' | 'strings' | 'organ' | 'lead' | 'supersaw' | 'bass' | 'pluck' | 'guitar';
export type DrumKitId = 'synth-808' | 'synth-acoustic';
export type MelodicMode = 'chord' | 'note';

interface KitBase {
  id: string;
  name: string;
  pads: PadSettings[]; // always 16
}

export interface DrumKit extends KitBase {
  kind: 'drums';
  source: DrumKitId;
}

export interface MelodicKit extends KitBase {
  kind: 'melodic';
  instrument: InstrumentId;
  tonic: string; // e.g. "C"
  scale: string; // mode name: ionian, aeolian, dorian, ...
  mode: MelodicMode;
}

export interface Chop {
  id: string;
  sampleId: string;
  start: number; // seconds
  end: number; // seconds
  fadeIn: boolean;
  fadeOut: boolean;
  reverse: boolean;
  normalize: boolean;
}

export interface UserKit extends KitBase {
  kind: 'user';
  /** chop id per pad (null = empty pad) */
  padChops: (string | null)[];
}

export type Kit = DrumKit | MelodicKit | UserKit;

export interface SampleMeta {
  id: string;
  name: string;
  duration: number;
  mime: string;
}

export interface PadEvent {
  grid: GridIndex;
  kitId: string;
  pad: number;
  time: number; // beats from loop start
  dur: number; // beats held (for hold-mode pads)
  /** 0..1, missing = normal (0.8). Accents (Shift + pad) are 1. */
  vel?: number;
}

export type QuantizeGrid = null | 4 | 8 | 16; // subdivisions per bar

export interface Layer {
  id: string;
  name: string;
  events: PadEvent[];
  muted: boolean;
  solo: boolean;
  volume: number;
  quantize: QuantizeGrid;
  /** delay of off-beat grid steps, 0..0.75 of a step (missing = straight) */
  swing?: number;
}

export type Bars = 1 | 2 | 4 | 8;

export interface Scene {
  id: string;
  name: string;
  bars: Bars;
  layers: Layer[];
  /** undo stack for removed layers (redo) */
  redo: Layer[];
}

export interface Project {
  version: 1;
  name: string;
  bpm: number;
  metronome: boolean;
  /** sidechain duck depth 0..1 (missing = default) */
  sidechain?: number;
  kits: Kit[];
  /** kit id loaded on each grid (the grid's bank) */
  gridKits: [string, string];
  scenes: Scene[];
  samples: SampleMeta[];
  chops: Chop[];
}

export type LiveParam = 'volume' | 'filter' | 'pitch' | 'key' | 'fx';
export const LIVE_PARAMS: LiveParam[] = ['volume', 'filter', 'pitch', 'key', 'fx'];

/** Focus target for gesture control. */
export type FocusTarget = { kind: 'master' } | { kind: 'grid'; grid: GridIndex } | { kind: 'layer'; layerId: string };

export interface Prefs {
  oneHandMode: boolean;
  swapHands: boolean;
  gpu: boolean;
  /** note repeat steps per beat: 2 = 1/8, 4 = 1/16, 3 = 1/8 triplets (missing = 4) */
  repeatRate?: number;
  /** record a scene's first layer freely (no click), inferring BPM and bars from it */
  freeLoop?: boolean;
  /** measured lag of the player's taps behind the clicks (ms); replaces the browser's latency estimate */
  inputOffsetMs?: number;
}

export const defaultPad = (): PadSettings => ({ gain: 1, pitch: 0, pan: 0, mode: 'oneshot', choke: null });
