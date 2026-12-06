# Audio layers: a layer can hold a looping vocal take

ADR 0002 keeps layers as pad events so quantize stays non-destructive and projects stay small. Vocals can't be pad events, so a layer may instead carry `audio: { sampleId, startBeat, takes }`. Each take is raw PCM captured on the AudioContext clock, cleaned, and stored as an ordinary Sample (IndexedDB, included in `.airjam` bundles, choppable like any import). A take is exactly one loop long and starts at `startBeat` (a punch-in on the bar line after you arm), so playback is at most two segments per loop pass, wrapping round the loop end. Audio layers play through a vocal channel (high-pass, compressor, own reverb/delay sends) instead of a grid bus, and render the same way offline, so exports, stems and resample include them.

Considered: a separate "audio track" outside scenes (doesn't loop with the scene, breaks mute/solo/volume and stems), and MediaRecorder capture (lossy and its start time isn't on the audio clock, so takes couldn't be lined up to the sample).

Consequences: a take is tied to the BPM it was recorded at; changing the tempo afterwards doesn't stretch it (it plays at its own speed, cut at the loop end). Changing a scene's bar count likewise doesn't resize takes. Every take is kept as a sample until deleted, so projects with many takes grow.
