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

export type InstrumentId = 'keys' | 'pad' | 'strings' | 'organ' | 'lead' | 'supersaw' | 'bass' | 'pluck' | 'guitar' | 'guitar-crunch' | 'guitar-lead';
export type DrumKitId = 'synth-808' | 'synth-acoustic';
export type MelodicMode = 'chord' | 'note';

interface KitBase {
  id: string;
  name: string;
  pads: PadSettings[]; // always 16
  /** snap grid a new layer takes when this kit plays its first hit (missing = 1/16) */
  quantize?: QuantizeGrid;
}

export interface DrumKit extends KitBase {
  kind: 'drums';
  source: DrumKitId;
}

export type ArpPattern = 'up' | 'down' | 'updown' | 'random';
/** '8' = 1/8 notes, '16' = 1/16 notes, '8t' = 1/8 triplets */
export type ArpRate = '8' | '16' | '8t';
export interface ArpSettings { on: boolean; pattern: ArpPattern; rate: ArpRate }

export interface MelodicKit extends KitBase {
  kind: 'melodic';
  instrument: InstrumentId;
  /** @deprecated kits follow Project.key (ADR 0011); only read when migrating old projects */
  tonic?: string;
  /** @deprecated see tonic */
  scale?: string;
  mode: MelodicMode;
  /** arpeggiator for chord pads (missing = off) */
  arp?: ArpSettings;
  /** guitar kits only: power chords on the chord pads, and palm-muted (damped) playing */
  guitar?: GuitarOptions;
}

export interface GuitarOptions {
  /** chord pads play root–fifth–octave power chords */
  power?: boolean;
  /** strings damped by the picking hand: short, dark, chunky notes */
  palmMute?: boolean;
}

/** The one key and scale every melodic kit in a project plays in. */
export interface ProjectKey {
  tonic: string; // e.g. "C"
  scale: string; // mode name: ionian, aeolian, dorian, ...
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
  /** id of the starter groove this layer came from (grooves.ts), if any */
  starter?: string;
  /** delay of off-beat grid steps, 0..0.75 of a step (missing = straight) */
  swing?: number;
  /** set on an audio layer (a recorded vocal loop, ADR 0014); its `events` stay empty */
  audio?: AudioLayer;
}

/**
 * A looping audio recording on a layer (ADR 0014). Every take is exactly one loop long and
 * starts at `startBeat` of the loop (a punch-in mid-loop), wrapping round the loop end.
 */
export interface AudioLayer {
  /** the take that plays (one of `takes`) */
  sampleId: string;
  startBeat: number;
  /** every take recorded on this layer, oldest first (sample ids) */
  takes: string[];
}

/** Reverb and delay send levels for the vocal channel, 0..1. */
export interface VocalMix {
  reverb: number;
  delay: number;
}

/**
 * How the mic is cleaned. off: raw. browser: the browser's own call-style noise suppression.
 * light / strong: RNNoise (strong also gates the take below the learned room tone).
 */
export type CleanLevel = 'off' | 'browser' | 'light' | 'strong';

export interface VocalPrefs {
  deviceId?: string;
  clean: CleanLevel;
  /** hear the mic through the vocal chain while recording (headphones only) */
  monitor: boolean;
  /** learned room-tone level in dBFS (after cleaning); the gate opens above it */
  floorDb?: number;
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

/** One step of the song order: a scene played `repeats` loops in a row. */
export interface ArrangementEntry {
  sceneId: string;
  repeats: number;
}

/** Per-grid send levels (0..1), indexed by grid. */
export interface Mix {
  reverb: [number, number];
  delay: [number, number];
}

export interface Project {
  version: 1;
  name: string;
  bpm: number;
  metronome: boolean;
  /** sidechain duck depth 0..1 (missing = default) */
  sidechain?: number;
  /** key every melodic kit plays in (missing in old projects: see harmony.ts projectKey) */
  key?: ProjectKey;
  /** reverb/delay sends per grid (missing = no sends, as saved before the mix existed) */
  mix?: Mix;
  kits: Kit[];
  /** kit id loaded on each grid (the grid's bank) */
  gridKits: [string, string];
  scenes: Scene[];
  /** song order for arrange mode (missing/empty = no arrangement) */
  arrangement?: ArrangementEntry[];
  /** vocal channel sends (missing = DEFAULT_VOCAL_MIX) */
  vocal?: VocalMix;
  samples: SampleMeta[];
  chops: Chop[];
}

export type LiveParam = 'volume' | 'filter' | 'pitch' | 'key' | 'fx';
export const LIVE_PARAMS: LiveParam[] = ['volume', 'filter', 'pitch', 'key', 'fx'];

/** Focus target for gesture control. */
export type FocusTarget = { kind: 'master' } | { kind: 'grid'; grid: GridIndex } | { kind: 'layer'; layerId: string };

export interface Prefs {
  /** softly light the chord pads that sound good next */
  hints: boolean;
  oneHandMode: boolean;
  swapHands: boolean;
  gpu: boolean;
  /** note repeat steps per beat: 2 = 1/8, 4 = 1/16, 3 = 1/8 triplets (missing = 4) */
  repeatRate?: number;
  /** record a scene's first layer freely (no click), inferring BPM and bars from it */
  freeLoop?: boolean;
  /** measured lag of the player's taps behind the clicks (ms); replaces the browser's latency estimate */
  inputOffsetMs?: number;
  /** mic input, cleaning and monitoring (missing = DEFAULT_VOCAL_PREFS) */
  vocal?: VocalPrefs;
}

export const defaultPad = (): PadSettings => ({ gain: 1, pitch: 0, pan: 0, mode: 'oneshot', choke: null });
