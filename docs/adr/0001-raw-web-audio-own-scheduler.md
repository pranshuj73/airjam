# Raw Web Audio with our own lookahead scheduler, no Tone.js

Pads call `AudioBufferSourceNode.start()` straight from `keydown`, and the looper runs on a small lookahead scheduler on the AudioContext clock (25ms tick, 120ms window). Tone.js was considered for the transport, but its default 100ms `lookAhead` fights the under-20ms key-to-sound target and it added nothing a ~100-line scheduler doesn't (see `docs/research/browser-audio-latency.md`, #3).
