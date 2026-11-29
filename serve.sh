#!/usr/bin/env bash
# Serve the airjam spike pages on localhost (camera/mic need a secure origin; localhost counts).
# Usage: ./serve.sh [port]   (default 8000)
set -euo pipefail
PORT="${1:-8000}"
cd "$(dirname "$0")/spikes"
echo "Latency spike: http://localhost:$PORT/latency/"
echo "Hands spike:   http://localhost:$PORT/hands/"
command -v pw-top >/dev/null && echo "Tip: run 'pw-top' in another terminal to see the PipeWire quantum."
exec python3 -m http.server "$PORT" --bind 127.0.0.1
