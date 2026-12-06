// Resample: bounce a scene to audio and bring it back as a sample, ready to chop.
import { set } from 'idb-keyval';
import { getEngine, samples, startAudio } from './controller';
import { encodeWav, renderScenes } from './export';
import { uid } from './kits';
import { sampleKey, store, toast, updateProject } from './store';
import { openChopEditor } from './ui/ChopEditor';
import type { Project, Scene } from './types';

/**
 * Sample-frame range of one loop pass taken from a render of two passes. Taking the second
 * pass means reverb and delay tails from the end of the loop wrap into its start, so the
 * bounce loops seamlessly.
 */
export function secondPass(bpm: number, bars: number, sampleRate: number): [start: number, length: number] {
  const len = Math.round(bars * 4 * (60 / bpm) * sampleRate);
  return [len, len];
}

export async function bounceLoop(project: Project, scene: Scene): Promise<AudioBuffer> {
  const full = await renderScenes(project, [scene], 2);
  const [start, len] = secondPass(project.bpm, scene.bars, full.sampleRate);
  const out = new AudioBuffer({ numberOfChannels: full.numberOfChannels, length: len, sampleRate: full.sampleRate });
  for (let c = 0; c < full.numberOfChannels; c++) out.copyToChannel(full.getChannelData(c).subarray(start, start + len), c);
  return out;
}

/** Bounce the scene, store it like an imported sample, and open it in the chop editor. */
export async function resampleScene(sceneId: string) {
  const p = store.get().project;
  const sc = p.scenes.find((s) => s.id === sceneId);
  if (!sc || !sc.layers.length) return;
  toast(`Resampling ${sc.name}…`);
  await startAudio();
  const loop = await bounceLoop(p, sc);
  const data = await encodeWav(loop).arrayBuffer();
  // decode on the live context so the buffer matches what imports produce
  const buf = await getEngine().ctx.decodeAudioData(data.slice(0));
  const id = uid();
  await set(sampleKey(id), data);
  samples.set(id, buf);
  const name = `${sc.name} (resampled ${p.bpm} BPM).wav`;
  updateProject((x) => ({ ...x, samples: [...x.samples, { id, name, duration: buf.duration, mime: 'audio/wav' }] }));
  openChopEditor(id);
}
