# DJ mode: browser feasibility

Question (#17): in our Web Audio stack, how do we get BPM/beatgrid, key detection, time-stretch without pitch shift, per-deck 3-band EQ/filter, and phrase-aligned scheduling? Which libraries fit (licence, size, latency), and what can we reuse?

## What `src/` already gives us

| Piece | Where | Reuse for DJ mode |
|---|---|---|
| `Bus` (input → duck → filter → gain, plus FX send) | `src/audio/engine.ts` | Becomes the per-deck channel strip; insert 3 EQ biquads before `filter`. `filterHz()` already maps 0..1 to a log sweep. |
| Sidechain `duck` gain | `src/audio/engine.ts` | Reusable as a crossfader/duck stage per deck. |
| `Graph` master: limiter (`DynamicsCompressor`), BPM-synced delay (`setBpm`) | `src/audio/engine.ts` | Master bus as-is; `setBpm` follows the master deck. |
| `playbackRate` + `retune()` with `setValueAtTime` | `src/audio/engine.ts` | Fine for "vinyl" pitch-bend nudges; not tempo-without-pitch. |
| Lookahead scheduler (`setInterval` 25 ms, `LOOKAHEAD` 0.12 s, sample-accurate `when`) | `src/controller.ts` | Phrase-aligned launch: schedule `start(when, offset)` on the next 16/32-beat boundary. |
| `sliceChop`, `peaks()` | `src/audio/chops.ts` | Waveform overview and slicing loops/cues from decoded tracks. |
| Hit detection used by chop editor auto-chop (commit a9f2f74) | chop editor | Onset envelope is the first stage of a BPM estimator. |
| `tonal` (already a dep) | package.json | Map detected key to Camelot / compatible keys. |
| Latency readout (`latencyMs`) | `src/ui/App.tsx` | Output-latency compensation for beat-sync display. See `browser-audio-latency.md`. |

## Feature by feature

**Time-stretch (tempo without pitch).** Web Audio has none: `AudioBufferSourceNode.playbackRate` resamples, so pitch moves with tempo ([Web Audio spec, playbackRate](https://webaudio.github.io/web-audio-api/#dom-audiobuffersourcenode-playbackrate)). Options:
- `HTMLMediaElement.preservesPitch` (default true) via `MediaElementAudioSourceNode` ([HTML spec](https://html.spec.whatwg.org/multipage/media.html#dom-media-preservespitch)). Zero bytes, but the algorithm is browser-defined, start time is not sample-accurate, so beat-sync drifts. Prototype only.
- **Signalsmith Stretch**, MIT, C++ compiled to WASM with an AudioWorklet wrapper (~tens of KB) ([repo](https://github.com/Signalsmith-Audio/signalsmith-stretch)). Good quality, real-time, per-deck worklet. Best fit.
- SoundTouch(JS), LGPL-2.1 ([soundtouch.surina.net](https://www.surina.net/soundtouch/)); WSOLA, cheap, audible artifacts on large ratios.
- Rubber Band, GPL-2.0 or paid commercial ([breakfastquay.com/rubberband](https://breakfastquay.com/rubberband/)); best quality, licence is a blocker unless the repo goes GPL.

**BPM + beatgrid.** `web-audio-beat-detector` (MIT, small, offline over an `AudioBuffer`, returns tempo and first-beat offset) ([repo](https://github.com/chrisguttandin/web-audio-beat-detector)). Offset + BPM = a constant beatgrid, which is right for most electronic tracks. Run in a Worker on load. Essentia.js `RhythmExtractor2013` gives beat positions for variable-tempo tracks ([essentia.js docs](https://mtg.github.io/essentia.js/)) but see licence below.

**Key detection.** Essentia.js `KeyExtractor` is the reference browser option, but Essentia.js is **AGPL-3.0** and the WASM is multi-MB ([repo](https://github.com/MTG/essentia.js)). Cheaper path: our own chromagram (FFT in a Worker) + Krumhansl-Schmuckler key profiles, ~100 lines, then `tonal` for Camelot. Offline, so latency is irrelevant.

**3-band EQ / filter.** Native: `BiquadFilterNode` `lowshelf` (~250 Hz) / `peaking` (~1 kHz) / `highshelf` (~4 kHz) ([spec](https://webaudio.github.io/web-audio-api/#BiquadFilterNode)). For DJ-style full kills, split with Linkwitz-Riley crossovers (two cascaded 2nd-order Butterworth biquads per side) into three gains. Existing `Bus.filter` stays as the one-knob HPF/LPF. Zero added latency, zero bytes.

**Phrase-aligned scheduling.** Already solved by the `controller.ts` lookahead clock: compute the next phrase boundary from the master deck's grid (`firstBeat + n * 60/bpm`, n a multiple of 16/32), then `start(when, offset)` / `setValueAtTime`. With a stretch worklet, drive tempo via an `AudioParam` so changes land on the same `when`.

## Recommended stack

- Decode: `decodeAudioData` into `AudioBuffer` (existing path).
- Analysis (Worker, on load): `web-audio-beat-detector` for BPM + first beat; homemade chroma + Krumhansl key; `tonal` for Camelot. Avoid Essentia.js unless we accept AGPL.
- Playback per deck: Signalsmith Stretch AudioWorklet (MIT) for tempo; `playbackRate` only for jog nudges.
- Channel strip: reuse `Bus`, add 3-band Linkwitz-Riley EQ in front of the existing filter; crossfader = two gains.
- Sync: reuse the `controller.ts` lookahead scheduler, with grid math on the master deck.
- Fallback/prototype: `<audio preservesPitch>` decks to validate UX before the worklet lands.

Not yet verified in this repo: worklet CPU cost with two decks on low-end mobile, and BPM detector accuracy on non-4/4 material. Benchmark both before committing.
