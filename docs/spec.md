# airjam: two-phase spec (draft)

Status: **draft.** Every design decision is settled on the [wayfinder map (#1)](https://github.com/pranshuj73/airjam/issues/1). Two numbers wait on the spike results (#10 latency, #11 hand tracking). They are marked ⚠️ below. Vocabulary follows [GLOSSARY.md](../GLOSSARY.md).

## Overview

airjam is a browser app. **Phase 1** is a keyboard pad instrument with a loop recorder. **Phase 2** adds camera hand tracking, so you can perform over a recorded track like a DJ.

## Stack

| Concern | Choice | Source |
|---|---|---|
| Platform | Browser web app | map Notes |
| Pad playback | Plain Web Audio. `AudioBufferSourceNode.start()` is called straight from `keydown` | #3 |
| Clock / looper | Own lookahead scheduler on the AudioContext clock (25ms tick, 120ms window). Tone.js was dropped because it added nothing over this | #3 |
| Parameter changes | `AudioParam.setTargetAtTime` ramps (no zipper noise) | #3 |
| Chord theory | tonal.js (`Key`, `Progression`, `Voicing.sequence`), pinned version | #13 |
| Hand tracking | `@mediapipe/tasks-vision` HandLandmarker, VIDEO mode, GPU delegate, pinned version | #4 |
| Storage | IndexedDB (project + imported audio) | #8, #9 |

**Latency target**: under 20ms from key to sound. ✅ Confirmed by the user on Linux (#10). If PipeWire's default 1024-frame quantum applies, document `PIPEWIRE_LATENCY=128/48000` as a setup step.

---

## Phase 1: Pad instrument + Record mode

### Pads & grids (#5)
- Two **grids** of 4x4 pads:
  - Left: `1 2 3 4 / Q W E R / A S D F / Z X C V`.
  - Right: `7 8 9 0 / U I O P / J K L ; / M , . /`.
- An on-screen switcher picks the **active grid**. **Bank** keys change that grid's kit, so each grid holds its kit independently.
- Per-pad settings:
  - gain
  - pitch offset (semitones)
  - pan
  - trigger mode: `one-shot` | `hold` | choke group id

### Kits
- **Built-in kits** use only CC0 or similarly permissive samples (#2). Each kit ships with a credits file.
  - Drums: Virtuosity Drums, VCSL percussion, uzu-drumkit, plus self-synthesized electronic hits.
  - Keys: VCSL or Osiris Piano.
  - Bass: Karoryfer.
  - Synth: CC0 or self-made.
  - Never bundle: Dirt-Samples, tidal-drum-machines, the mridangam bank (CC-BY-SA). Salamander piano only with a credit.
  - Before shipping, check each chosen sfzinstruments repo's LICENSE file.
  - Ship as one-shots in Opus/MP3.
- **Melodic kits** have a key, a scale, and a mode:
  - **Chord mode**: the 16 pads hold diatonic chords of the key (triads, 7ths, add9/sus), and the diminished chord is left out. Rows are grouped by tonic / subdominant / dominant role, and chords are voice-led with `Voicing.sequence` inside a fixed register (#13).
  - **Note mode**: the 16 pads hold single scale notes, for bass and leads.
- A **user kit** is built from chops (below) and behaves like any built-in kit.

### Import & chop (#8)
- Drag-drop or a file picker. Any format the browser can decode, max 10 minutes.
- The full original is stored in IndexedDB, and **chops** are `{sampleId, start, end, fadeIn, fadeOut, reverse, normalize}` region references.
- A waveform editor (zoom + scroll) where chop points are set by hand. No snapping.
- Chops auto-fill the user kit's pads in order. Drag a chop onto a pad to reassign it.
- A chop plays according to its pad's trigger mode.

### Looper / Record mode (#6)
- A **track** has one BPM, an optional metronome, and a 1-bar count-in.
- Track = ordered list of **scenes**. Scene = stack of **layers** that share a length of 1, 2, 4 or 8 bars, chosen before the first layer.
- A layer stores **pad events** `{pad, kitRef, time, duration}`, not audio.
- Quantize: optional per layer, 1/16 by default, non-destructive.
- Layer controls: mute, solo, volume, undo/redo last layer, clear.

### Training wheels mode (#12, #13)
- Opt-in. Melodic pads become all-curated chords generated from rules: one key per grid, diatonic minus diminished, voice-led.
- **Vibe** = mode + a Roman-numeral progression:
  - happy: I–V–vi–IV
  - chill: maj7 chords, ii–V–I
  - dark: i–VI–III–VII
  - hype: i–VII–VI–VII or Mixolydian bVII
- This vibe mapping needs testing with users.
- Guard-rails:
  - The chord/key gesture swaps the vibe.
  - Pitch moves only in octaves and fifths.
  - Recorded hits are always quantized.
  - Volume, filter and FX ranges are capped.

### Persistence & export (#9)
- A single project, autosaved to IndexedDB on every change.
- Export/import as a `.airjam` bundle (zip: project JSON + imported originals). Built-in kits are referenced by id.
  - Importing replaces the current project, so it asks for confirmation and offers to export first.
- Audio export:
  - Live mode recording (gestures included).
  - Offline render of a scene or track (`OfflineAudioContext`, WAV).
  - Per-layer stems.
- Gesture settings, one-hand mode, focus target and training wheels are global preferences, not saved per project.

---

## Phase 2: Live mode + gesture control

### Live controls (#6)
- Record and Live mode are merged into one screen (ADR-0005). Gesture/live-parameter changes are never recorded into layers.
- Plays back the recorded track. A queued scene launches at the end of the current loop.
- Pads stay playable over the track. Nothing is recorded unless a layer is armed.

### Gesture scheme (#7)
- **Parameter selector** (left hand, finger count):

  | Fingers | Parameter |
  |---|---|
  | 1 | volume |
  | 2 | filter (low-pass cutoff) |
  | 3 | pitch: ±12 semitones, snapped to semitones, tempo unchanged |
  | 4 | chord/key: transposes the key and keeps scale degrees; drums untouched; lands on the next bar |
  | 5 | FX: reverb + delay send |
  | fist | release (the value is kept) |

  A count must hold for ~150ms before it registers (hysteresis). ⚠️ The threshold gets tuned from #11.
- **Value hand** (right hand): absolute hand openness. A closed fist is 0 and an open palm is full intensity, smoothed with a 1€ filter. *(Changed from pinch-drag at the user's request after trying v1.)*
- **One-hand mode** (toggle): the left hand plays pads. The parameter is picked with `T` / `Y` (or a click), and the right hand's openness sets it.
- **Target**: the master mix by default. A key can focus the active grid or one layer.
- Expected motion-to-sound latency is ~30–60ms (#4). That's fine for continuous controls, and gestures never trigger pads. ⚠️ Confirm from #11.
- Hand tracking runs on the main thread (`detectForVideo` is synchronous). Audio scheduling must not depend on main-thread timing.

---

## Open items before build
- [x] #10: latency feels fine on the user's machine.
- [ ] #11: fps, finger-count stability, pinch-drag feel, audio stalls.
- [ ] Before shipping: verify the LICENSE file of each chosen sample source.
