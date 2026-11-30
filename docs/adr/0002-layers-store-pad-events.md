# Layers store pad events, not audio

A layer records `{pad, kit, time, duration}` events and is re-synthesised on playback, instead of capturing audio. This keeps quantize non-destructive, keeps projects small, and lets kit/pad edits and key changes apply to recorded material. The cost: a layer depends on its kit still existing, so removing a kit drops the layer events that used it.
