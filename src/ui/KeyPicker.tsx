// Project-level key and scale: every melodic kit plays in it (ADR 0011).
import { Mode, Note } from 'tonal';
import { projectKey, TONICS } from '../harmony';
import { updatePrefs, updateProject, useStore } from '../store';
import type { ProjectKey } from '../types';

const SCALES = Mode.names().filter((m) => m !== 'locrian');

export function KeyPicker() {
  const tonic = useStore((s) => projectKey(s.project).tonic);
  const scale = useStore((s) => projectKey(s.project).scale);
  const set = (patch: Partial<ProjectKey>) => updateProject((p) => ({ ...p, key: { ...projectKey(p), ...patch } }));
  const hints = useStore((s) => s.prefs.hints);
  const notes = Mode.notes(scale, tonic).map((n) => Note.pitchClass(n)).join(' ');
  return (
    <span className="key-picker" title={`Every melodic kit plays in this key: ${notes}`}>
      <label>Key
        <select value={tonic} onChange={(e) => set({ tonic: e.target.value })} aria-label="Project key">
          {TONICS.map((t) => <option key={t}>{t}</option>)}
        </select>
      </label>
      <select value={scale} onChange={(e) => set({ scale: e.target.value })} aria-label="Project scale">
        {SCALES.map((m) => <option key={m}>{m}</option>)}
      </select>
      <label title="Softly light the chord pads that sound good after the one you just played">
        <input type="checkbox" checked={hints} onChange={(e) => updatePrefs({ hints: e.target.checked })} /> Hints
      </label>
    </span>
  );
}
