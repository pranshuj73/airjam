# MediaPipe HandLandmarker with our own features, on the main thread

Hand tracking uses `@mediapipe/tasks-vision` HandLandmarker (VIDEO mode, GPU delegate) and computes finger count and openness from landmarks ourselves, smoothed with a 1€ filter, rather than using `GestureRecognizer`'s canned poses. Detection runs synchronously on the main thread, so audio scheduling must never depend on main-thread timing (see `docs/research/browser-hand-tracking.md`, #4).
