# Sustained notes use crossfaded loops in pre-rendered buffers

Holding a pad on a sustaining instrument (pad, strings, organ, lead, supersaw) loops a steady region of its rendered buffer until key-up, then applies the instrument's release. Keys decay naturally and get a short damper release, and synth bass and plucks stay one-shot. We chose baked crossfade loops over realtime oscillator voices so retune, layer playback and offline export keep a single buffer-voice path (see `docs/research/sustain-and-release.md`).
