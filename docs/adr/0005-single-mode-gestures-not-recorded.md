# One mode: record and perform at once, gestures are not recorded

Record mode and Live mode were merged into a single screen: live controls, camera, pad inspector and scenes are all available together, so you can ride gestures while laying down layers. Gesture and live-parameter changes are deliberately **not** written into layers: layers hold only pad events (ADR-0002), so a take stays editable and the mix moves stay a performance on top. The only way to capture gesture moves is the "Record performance" audio recording.

## Considered Options

- Keep two modes: rejected, switching modes to tweak a mix while recording was friction with no benefit.
- Automation lanes that record gesture moves into layers: rejected for now; it makes layers carry parameter state and complicates focus targets and undo.
