# Sustaining notes while a pad is held

Question: which instruments should keep sounding while a pad is held, and how do we do that with pre-rendered buffers?

## How real instruments behave

| Family | While the key is held | On key-up |
|---|---|---|
| Organ, strings, synth pads, leads | Steady tone for as long as you hold (amplitude envelope sustain > 0) | Release tail (organ ~instant, pads ~0.5–1 s) |
| Piano / electric piano | Keeps decaying to silence even if held; holding only stops the damper | Damper cuts it short over ~0.1–0.3 s |
| Plucks, mallets, drums, synth bass | Fixed decay, key length irrelevant | Nothing; plays out |

So it isn't only pianos and synths: **sustaining** sounds (organ, strings, pads, leads) need a hold that lasts as long as the key, while **decaying** sounds (keys) only need a soft release on key-up. Plucks, drums and the synth bass stay one-shot; the bass is kept short and punchy on purpose.

This is the standard ADSR split used by synths and by sampler formats. SFZ, for example, expresses it as `loop_mode` (`no_loop`, `one_shot`, `loop_continuous`, `loop_sustain`) plus `ampeg_release` ([sfzformat.com opcodes](https://sfzformat.com/opcodes/loop_mode/)).

## Doing it with buffers

Pads are pre-rendered `AudioBuffer`s, so they can't play forever on their own. Samplers fix this with a **sustain loop**:

- Render attack + decay, then a stretch where the envelope sits at its sustain level.
- Pick a loop region inside that steady stretch and **crossfade** its end into the audio just before its start, so the seam doesn't click. Web Audio's `loop` has no crossfade, so it's baked into the buffer.
- Play with `AudioBufferSourceNode.loop = true`, `loopStart`/`loopEnd` while the key is held ([Web Audio spec, AudioBufferSourceNode looping](https://webaudio.github.io/web-audio-api/#AudioBufferSourceNode)). On key-up, run the release envelope and stop.
- Modulation inside the loop (vibrato LFOs) is set to a whole number of cycles across the loop, so it lines up too. Detune beating between saws doesn't line up exactly; the 250 ms crossfade hides it.

Realtime oscillator voices would sustain natively. We rejected them for now: pitch/key retune, layer playback and offline WAV export all assume buffer voices with `playbackRate`, and a buffer loop keeps a single code path.

## What airjam does

- Each instrument declares `sustain | decay | oneshot`, a release time, and (for sustaining ones) a loop region. See `src/audio/synth.ts`.
- New melodic kits default to `hold` trigger mode unless the instrument is one-shot.
- Recorded hold durations play back with the same release, so playback sounds like the take.
