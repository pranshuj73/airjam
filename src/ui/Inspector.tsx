import { Mode, Note } from 'tonal';
import { projectKey } from '../harmony';
import { ARP_PATTERNS, ARP_RATES, DEFAULT_ARP } from '../arp';
import { INSTRUMENT_IDS, instrumentName } from '../audio/synth';
import { isGuitar } from '../audio/guitar';
import { melodicKit, userKit } from '../kits';
import { updateProject, updateUi, useStore } from '../store';
import type { ArpSettings, InstrumentId, Kit, PadSettings, QuantizeGrid } from '../types';
import { usePanelKeys } from './panelKeys';
import { padBindings } from './padKeys';

function patchKit(id: string, fn: (k: Kit) => Kit) {
  updateProject((p) => ({ ...p, kits: p.kits.map((k) => (k.id === id ? fn(k) : k)) }));
}

export function Inspector() {
  usePanelKeys('pad', padBindings);
  const project = useStore((s) => s.project);
  const ui = useStore((s) => s.ui);
  const grid = ui.selectedPad?.grid ?? ui.activeGrid;
  const kit = project.kits.find((k) => k.id === project.gridKits[grid]) ?? project.kits[0];
  const key = projectKey(project);
  const padIdx = ui.selectedPad?.grid === grid ? ui.selectedPad.pad : null;
  const pad = padIdx !== null ? kit.pads[padIdx] : null;

  const setPad = (patch: Partial<PadSettings>) =>
    padIdx !== null && patchKit(kit.id, (k) => ({ ...k, pads: k.pads.map((p, i) => (i === padIdx ? { ...p, ...patch } : p)) }));

  const setArp = (patch: Partial<ArpSettings>) =>
    patchKit(kit.id, (k) => (k.kind === 'melodic' ? { ...k, arp: { ...DEFAULT_ARP, ...k.arp, ...patch } } : k));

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
    <section className="panel inspector" data-panel="pad">
      <h2>Kit · {grid === 0 ? 'left' : 'right'} grid</h2>
      <label>Name <input value={kit.name} onChange={(e) => patchKit(kit.id, (k) => ({ ...k, name: e.target.value }))} /></label>
      <label title="Snap grid a new layer uses when this kit plays its first hit. Change a recorded layer's snap in the timeline.">Snap
        <select value={kit.quantize === undefined ? 16 : kit.quantize ?? ''}
          onChange={(e) => patchKit(kit.id, (k) => ({ ...k, quantize: (e.target.value === '' ? null : +e.target.value) as QuantizeGrid }))}>
          <option value={16}>1/16</option><option value={8}>1/8</option><option value={4}>1/4</option><option value="">off</option>
        </select>
      </label>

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
          {isGuitar(kit.instrument) && (
            <div className="row">
              <label title="Chord pads play root–fifth–octave power chords"><input type="checkbox" checked={!!kit.guitar?.power} onChange={(e) => patchKit(kit.id, (k) => ({ ...k, guitar: { ...(k.kind === 'melodic' ? k.guitar : {}), power: e.target.checked } }))} /> Power chords</label>
              <label title="Strings damped by the picking hand: short, chunky notes"><input type="checkbox" checked={!!kit.guitar?.palmMute} onChange={(e) => patchKit(kit.id, (k) => ({ ...k, guitar: { ...(k.kind === 'melodic' ? k.guitar : {}), palmMute: e.target.checked } }))} /> Palm mute</label>
            </div>
          )}
          {kit.mode === 'chord' && (
            <div className="row">
              <label title="Hold a chord pad to play its notes one at a time, in time with the beat (N)">Arp
                <select
                  value={kit.arp?.on ? kit.arp.pattern : ''}
                  onChange={(e) => setArp(e.target.value ? { on: true, pattern: e.target.value as ArpSettings['pattern'] } : { on: false })}
                >
                  <option value="">Off</option>
                  {ARP_PATTERNS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
              <label>Rate
                <select value={kit.arp?.rate ?? DEFAULT_ARP.rate} onChange={(e) => setArp({ rate: e.target.value as ArpSettings['rate'] })}>
                  {ARP_RATES.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
            </div>
          )}
          <p className="hint">
            Plays in the project key, {key.tonic} {key.scale} (set it in Project: Space o): {Mode.notes(key.scale, key.tonic).map((n) => Note.pitchClass(n)).join(' ')}
          </p>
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
          <label title="Hitting this pad ducks the other grid">
            <input type="checkbox" checked={!!pad.sidechain} onChange={(e) => setPad({ sidechain: e.target.checked })} /> Sidechain trigger
          </label>
        </div>
      ) : <p className="hint">Press or click a pad to edit it.</p>}
    </section>
  );
}
