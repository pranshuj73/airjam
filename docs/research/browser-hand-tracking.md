# Browser hand tracking feasibility (issue #4)

**Question:** Which browser hand-tracking library gives reliable landmarks and gestures at real-time frame rates while sharing the main thread/GPU with the audio engine? Which hand features can be detected robustly, and with what latency and jitter?

## Recommendation

Use **MediaPipe Tasks Vision `HandLandmarker`** (`@mediapipe/tasks-vision`) in `VIDEO` mode with `delegate: "GPU"` and `numHands` set to 1 or 2. Compute your own features from the landmarks instead of using `GestureRecognizer` for the continuous controls. Smooth each feature with a **1€ filter**. Run the Web Audio graph on the audio rendering thread (AudioWorklet or native nodes) and send it only parameter updates, so vision jank never blocks audio.

## Library options

| Option | Status | Notes |
|---|---|---|
| MediaPipe Tasks `HandLandmarker` | Current, maintained | 21 landmarks per hand, plus world landmarks in metres and a handedness label. Has a GPU delegate. [1] |
| MediaPipe Tasks `GestureRecognizer` | Current | Same landmarks, plus 8 canned poses: None, Closed_Fist, Open_Palm, Pointing_Up, Thumb_Down, Thumb_Up, Victory, ILoveYou. No `LIVE_STREAM` mode on Web. [3] |
| TF.js `hand-pose-detection` | Wrapper | It runs the same MediaPipe Hands model, using either the `mediapipe` or `tfjs` runtime. It adds no new model and publishes no FPS figures. [4] |

## Latency (first-party benchmarks)

- HandLandmarker (full), whole pipeline on a Pixel 6: **17.12 ms on CPU, 12.27 ms on GPU** [2].
- GestureRecognizer on a Pixel 6: **16.76 ms on CPU, 20.87 ms on GPU** [3].
- No desktop or browser benchmarks are published. We have to measure this ourselves (see the spike below).
- Palm detection is the expensive stage. In VIDEO mode the task reuses the previous frame's hand box and re-runs palm detection only when presence drops below `minHandPresenceConfidence` or the IoU drops below `minTrackingConfidence` [2]. Steady-state frames therefore cost less than the first frame and the recovery frames.
- On Web, the docs recommend calling `detectForVideo(frame, timestampMs)` synchronously from `requestAnimationFrame` [1]. The call is synchronous, so it blocks whichever thread runs it. That is a reason to move it to a Worker on an OffscreenCanvas, or at least to keep audio off the main thread. (This is an inference from the API being synchronous; the docs do not state it.)

Rough end-to-end budget, by inference: camera frame interval (about 33 ms at 30 fps, or 16 ms at 60 fps) + inference (about 10–20 ms) + filter lag. Motion-to-sound latency will be about 30–60 ms, so the control path cannot meet the 20 ms target. The 20 ms target only works for audio output latency. Continuous controls such as volume, filter and pitch bend tolerate this. Discrete triggers such as chord changes feel it more.

## Features that can be computed robustly

All features below are derived from the documented outputs [1]:

- **Hand height and x position:** the normalized `y` and `x` of the wrist or palm centre. Robust and continuous. Good for volume and filter.
- **Pinch distance:** the distance from thumb tip (landmark 4) to index tip (landmark 8). Normalize it by hand size (for example wrist to middle-finger MCP), or use world landmarks in metres. Good for continuous filter or depth control.
- **Finger count and extended fingers:** compare tip and PIP joints along the hand axis. Works reasonably when the palm faces the camera. Becomes unreliable when fingers are occluded or the hand is side-on. Use hysteresis and a dwell time.
- **Discrete poses:** the 8 canned GestureRecognizer categories, or a custom classifier [3]. Suited to chord or scale selection with debouncing.
- **Handedness:** reported per hand. The labels assume an unmirrored image, so they flip if you mirror the video [1]. This matters for the one-hand/two-hand switch.
- **Depth (`z`):** relative to the wrist only [1]. Not reliable as an absolute "push" control. Use apparent hand size as a proxy instead.

## Jitter

MediaPipe publishes no jitter figures. Raw landmarks jitter noticeably when the hand is still. The standard fix is the **1€ filter**, an adaptive low-pass filter [5]. Its `mincutoff` setting trades jitter against lag at low speed, and `beta` reduces lag during fast motion. To tune it, set `beta = 0`, lower `mincutoff` while holding the hand still until the jitter is gone, then raise `beta` in ×10 steps while moving fast [5]. Also quantize pitch and key outputs to scale steps with hysteresis, so values do not flicker at the boundaries.

## Open questions / next spike

1. Measure `detectForVideo` time and fps on target laptops (integrated GPU), with 1 and 2 hands, on the main thread vs a Worker.
2. Check whether GPU inference hurts the audio callback (listen for underruns at a 128-frame quantum).
3. Measure perceived lag for chord switching. Consider audio-side quantization of changes to beat boundaries.

## Sources

1. MediaPipe Hand Landmarker, Web guide: https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker/web_js
2. MediaPipe Hand Landmarker overview (models, benchmarks, tracking): https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker
3. MediaPipe Gesture Recognizer: https://developers.google.com/edge/mediapipe/solutions/vision/gesture_recognizer
4. TF.js hand-pose-detection: https://github.com/tensorflow/tfjs-models/tree/master/hand-pose-detection
5. 1€ Filter (Casiez et al.): https://gery.casiez.net/1euro/
