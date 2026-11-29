# Browser audio engine & latency on Linux

Research for issue #3. Question: can a Web Audio app get from key press to sound in under ~20 ms on Linux (Chrome/Firefox, PipeWire), and which stack fits one-shot pads, real-time pitch/filter/volume, and a BPM-synced overdub looper?

## TL;DR

- **Feasible, but you have to measure it, not assume it.** The spec's lowest-latency mode is `latencyHint: "interactive"`, and it is the default. The engine renders in 128-frame quanta, about 2.7 ms at 48 kHz. PipeWire's default quantum is 1024 frames (about 21 ms at 48 kHz), but a client can request a smaller one, down to the 32-frame minimum. What the browser actually ends up with is exposed at runtime through `baseLatency` and `outputLatency`.
- **Recommendation:** use raw Web Audio. Play pads with `AudioBufferSourceNode.start(0)` straight from the `keydown` handler, and use `AudioParam` ramps for pitch, filter and volume. Use Tone.js only for the transport/looper, or write a small lookahead scheduler, and set `lookAhead` very low (or to 0) for anything live. Tone's default `lookAhead` of 0.1 s adds 100 ms on its own.
- AudioWorklet isn't needed for playback or effects that native nodes already cover. Use it later for custom DSP, or to record the looper's input sample-accurately.

## Findings

### Spec-level latency controls
- `AudioContextLatencyCategory "interactive"`: "Provide the lowest audio output latency possible without glitching. This is the default." [Web Audio spec, #dom-audiocontextlatencycategory-interactive](https://webaudio.github.io/web-audio-api/#dom-audiocontextlatencycategory-interactive)
- The render quantum defaults to 128 frames. A `renderSizeHint` of `"hardware"` lets the UA match the hardware size. [spec #render-quantum-sizes](https://webaudio.github.io/web-audio-api/#render-quantum-sizes)
- `baseLatency` is the processing latency inside the context, and `outputLatency` is the estimated time from handoff to the host until the device plays the sample. [spec #dom-audiocontext-baselatency](https://webaudio.github.io/web-audio-api/#dom-audiocontext-baselatency), [MDN outputLatency](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/outputLatency). MDN lists `outputLatency` as Baseline since March 2025, so it works in both Chrome and Firefox.
- **Implication:** log `ctx.baseLatency + ctx.outputLatency` on startup and check it against the 20 ms budget. The browser's main-thread event dispatch (`keydown`) comes on top of that.

### PipeWire
- Defaults: `default.clock.rate` 48000, `default.clock.quantum` 1024, `min-quantum` 32, `max-quantum` 8192. The quantum is used "when no client specifies one". [pipewire.conf(5)](https://docs.pipewire.org/page_man_pipewire_conf_5.html)
- A 1024 quantum alone is about 21 ms, which blows the budget. If measured latency is high, force a lower quantum, for example `pw-metadata -n settings 0 clock.force-quantum 256` (about 5.3 ms), or set `PIPEWIRE_LATENCY=256/48000` for the browser process. These are user-side tuning knobs; you can't control them from the page.
- Not verified from source: the exact buffer size Chrome and Firefox request through their PulseAudio/PipeWire backends. Measure it on the target machine.

### Tone.js
- `Context` defaults: `latencyHint: "interactive"`, `lookAhead: 0.1`, `updateInterval: 0.05`. [Tone/core/context/Context.ts (v15.1.0)](https://github.com/Tonejs/Tone.js/blob/main/Tone/core/context/Context.ts)
- "lookAhead: The amount of time into the future events are scheduled". Setting it to 0 gives the lowest latency. [Tone Context docs](https://tonejs.github.io/docs/15.0.4/classes/Context.html)
- Tone is a good fit for `Transport` (BPM, loop points, quantized start) and for `Player`/`Sampler`. Live triggers must use `now()` with `lookAhead` 0, or skip Tone and call native nodes directly.

## Suggested stack for airjam
1. A single `AudioContext({ latencyHint: "interactive" })`, resumed on the first user gesture.
2. Pads: decode samples into `AudioBuffer`s up front. On `keydown`, create a new `AudioBufferSourceNode` → per-pad `GainNode` → shared `BiquadFilterNode` → master gain, then call `start()`. Use `e.repeat` to ignore key auto-repeat.
3. Hand-tracking controls: drive `playbackRate`/`detune`, filter `frequency`, and `gain` with `setTargetAtTime` so the parameter changes don't click.
4. Looper: schedule on `ctx.currentTime` against a BPM grid (Tone `Transport`, or a ~25 ms lookahead timer). Record each overdub into buffers, aligned to bar boundaries and compensated by `outputLatency` plus input latency.
5. AudioWorklet: optional, for a custom recorder or DSP.

## Open items
- Measure real key-to-sound latency on Chrome and Firefox under PipeWire: `outputLatency` logging plus a loopback or mic recording test.
- Confirm which quantum each browser actually requests (`pw-top` shows the per-client quantum).
