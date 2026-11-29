# airjam spikes (throwaway)

Run these over a local server, because camera and mic access need http://localhost: `python3 -m http.server 8000`

- `latency/`: ticket #10. Shows baseLatency/outputLatency and measures key-to-sound latency with a mic loopback. Run `pw-top` alongside it.
- `hands/`: ticket #11. MediaPipe HandLandmarker + Web Audio loop. Left-hand finger count selects a parameter, and a right-hand pinch-drag sets its value.
