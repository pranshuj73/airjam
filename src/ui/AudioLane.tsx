// An audio layer's lane: the playing take's waveform laid across the loop, wrapped round the
// loop end the way it plays (ADR 0014).
import { memo, useEffect, useRef } from 'react';
import { audioSegments } from '../audioLayers';
import { samples, secondsPerBeat } from '../controller';
import type { AudioLayer } from '../types';

export const AudioLane = memo(function AudioLane({ audio, loop, color }: { audio: AudioLayer; loop: number; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const draw = () => {
      const dpr = devicePixelRatio || 1;
      const w = cv.clientWidth, h = cv.clientHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const g = cv.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const buf = samples.get(audio.sampleId);
      if (!buf) {
        g.fillStyle = color; g.globalAlpha = 0.5;
        g.font = '11px system-ui'; g.fillText(audio.takes.length ? 'loading take…' : 'no take yet', 6, h / 2 + 4);
        return;
      }
      const data = buf.getChannelData(0);
      const spb = secondsPerBeat();
      g.fillStyle = color;
      for (const seg of audioSegments(audio.startBeat, loop)) {
        const x0 = (seg.atBeat / loop) * w, x1 = ((seg.atBeat + seg.beats) / loop) * w;
        const f0 = seg.offsetBeats * spb * buf.sampleRate;
        const perPx = (seg.beats * spb * buf.sampleRate) / Math.max(1, x1 - x0);
        for (let x = Math.floor(x0); x < x1; x++) {
          const a = Math.floor(f0 + (x - x0) * perPx), b = Math.min(data.length, Math.floor(a + perPx));
          let p = 0;
          for (let i = Math.max(0, a); i < b; i++) p = Math.max(p, Math.abs(data[i]));
          const bh = Math.max(1, Math.min(1, p * 1.5) * h);
          g.fillRect(x, (h - bh) / 2, 1, bh);
        }
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [audio, loop, color]);
  return <canvas ref={ref} className="hits" aria-hidden />;
});
