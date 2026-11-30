import { Mode, Note } from 'tonal';
import { INSTRUMENT_IDS, instrumentName } from '../audio/synth';
import { melodicKit, userKit } from '../kits';
import { updateProject, updateUi, useStore } from '../store';
import { VIBES } from '../theory';
import type { InstrumentId, Kit, PadSettings } from '../types';

const TONICS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

function patchKit(id: string, fn: (k: Kit) => Kit) {
  updateProject((p) => ({ ...p, kits: p.kits.map((k) => (k.id === id ? fn(k) : k)) }));
}

export function Inspector() {
  const project = useStore((s) => s.project);
  const ui = useStore((s) => s.ui);
  const tw = useStore((s) => s.prefs.trainingWheels);
  const vibe = useStore((s) => s.prefs.vibe);
  const grid = ui.selectedPad?.grid ?? ui.activeGrid;
  const kit = project.kits.find((k) => k.id === project.gridKits[grid]) ?? project.kits[0];
  const padIdx = ui.selectedPad?.grid === grid ? ui.selectedPad.pad : null;
  const pad = padIdx !== null ? kit.pads[padIdx] : null;

  const setPad = (patch: Partial<PadSettings>) =>
    padIdx !== null && patchKit(kit.id, (k) => ({ ...k, pads: k.pads.map((p, i) => (i === padIdx ? { ...p, ...patch } : p)) }));

  const addKit = (kind: 'melodic' | 'user') =>
    updateProject((p) => {
      const k = kind === 'user' ? userKit(`My chops ${p.kits.filter((x) => x.kind === 'user').length + 1}`) : melodicKit('keys', 'New keys');
      const gridKits = [...p.gridKits] as [string, string];
      gridKits[grid] = k.id;
      return { ...p, kits: [...p.kits, k], gridKits };
    });

  const removeKit = () =>
    updateProject((p) => {
      if (p.kits.length <= 2) return p;
      const kits = p.kits.filter((k) => k.id !== kit.id);
      const gridKits = p.gridKits.map((g) => (g === kit.id ? kits[0].id : g)) as [string, string];
      // drop layer events that used this kit
      const scenes = p.scenes.map((sc) => ({ ...sc, layers: sc.layers.map((l) => ({ ...l, events: l.events.filter((e) => e.kitId !== kit.id) })) }));
      return { ...p, kits, gridKits, scenes };
    });

  return (
    <section className="panel inspector">
      <h2>Kit · {grid === 0 ? 'left' : 'right'} grid</h2>
      <label>Name <input value={kit.name} onChange={(e) => patchKit(kit.id, (k) => ({ ...k, name: e.target.value }))} /></label>

      {kit.kind === 'melodic' && (
        <>
          <label>Instrument
            <select value={kit.instrument} onChange={(e) => patchKit(kit.id, (k) => ({ ...k, instrument: e.target.value as InstrumentId }))}>
              {INSTRUMENT_IDS.map((id) => <option key={id} value={id}>{instrumentName(id)}</option>)}
            </select>
          </label>
          <label>Pads play
            <select value={kit.mode} onChange={(e) => patchKit(kit.id, (k) => ({ ...k, mode: e.target.value as 'chord' | 'note' }))}>
              <option value="chord">Chords (chord mode)</option>
              <option value="note">Single notes (note mode)</option>
            </select>
          </label>
          {tw ? (
            <p className="hint">Training wheels is on: pads follow the <b>{VIBES[vibe].name}</b> vibe. Key and scale are locked.</p>
          ) : (
            <div className="row">
              <label>Key
                <select value={kit.tonic} onChange={(e) => patchKit(kit.id, (k) => ({ ...k, tonic: e.target.value }))}>
                  {TONICS.map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
              <label>Scale
                <select value={kit.scale} onChange={(e) => patchKit(kit.id, (k) => ({ ...k, scale: e.target.value }))}>
                  {Mode.names().filter((m) => m !== 'locrian').map((m) => <option key={m}>{m}</option>)}
                </select>
              </label>
            </div>
          )}
          <p className="hint">Notes in key: {Mode.notes(kit.scale, kit.tonic).map((n) => Note.pitchClass(n)).join(' ')}</p>
        </>
      )}

      {kit.kind === 'user' && (
        <p className="hint">Your chops. <button onClick={() => updateUi({ modal: 'chopEditor' })}>Open chop editor</button> and drag chops onto these pads.</p>
      )}

      <div className="row">
        <button onClick={() => addKit('melodic')}>+ Melodic kit</button>
        <button onClick={() => addKit('user')}>+ User kit</button>
        <button onClick={removeKit} disabled={project.kits.length <= 2} title="Delete this kit">Delete kit</button>
      </div>

      <h2>Pad {pad && padIdx !== null ? padIdx + 1 : '–'}</h2>
      {pad ? (
        <div className="pad-settings">
          <label>Gain <input type="range" min={0} max={1.5} step={0.01} value={pad.gain} onChange={(e) => setPad({ gain: +e.target.value })} /><span>{pad.gain.toFixed(2)}</span></label>
          <label>Pitch <input type="range" min={-24} max={24} step={1} value={pad.pitch} onChange={(e) => setPad({ pitch: +e.target.value })} /><span>{pad.pitch > 0 ? '+' : ''}{pad.pitch} st</span></label>
          <label>Pan <input type="range" min={-1} max={1} step={0.05} value={pad.pan} onChange={(e) => setPad({ pan: +e.target.value })} /><span>{pad.pan.toFixed(2)}</span></label>
          <label>Trigger
            <select value={pad.mode} onChange={(e) => setPad({ mode: e.target.value as PadSettings['mode'] })}>
              <option value="oneshot">One-shot</option>
              <option value="hold">Hold</option>
            </select>
          </label>
          <label>Choke group
            <select value={pad.choke ?? ''} onChange={(e) => setPad({ choke: e.target.value === '' ? null : +e.target.value })}>
              <option value="">None</option>
              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
      ) : <p className="hint">Press or click a pad to edit it.</p>}
    </section>
  );
}
