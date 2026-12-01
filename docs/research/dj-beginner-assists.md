# Making beginner mixes reliably sound good

Question ([#16](https://github.com/pranshuj73/airjam/issues/16)): which constraints, auto-assists and tips make a beginner's two-deck mix near-deterministically sound good, and which controls to hide or merge.

## What the pros ship

| Assist | What it does | Source |
|---|---|---|
| Beatgrid + Sync | Analysis places a beat grid; sync matches tempo and phase to it. Everything else (quantize, beat FX) depends on the grid. | [rekordbox manual](https://www.scribd.com/document/477571145/rekordbox5-5-0-manual-EN-pdf), [Serato sync](https://support.serato.com/hc/en-us/articles/225122628) |
| Quantize | Cues, loops and jumps snap to the next beat on the grid. Only works on analyzed tracks. | [rekordbox manual](https://www.scribd.com/document/477571145/rekordbox5-5-0-manual-EN-pdf), [Pioneer community](https://community.pioneerdj.com/hc/en-us/community/posts/28346203811737-Please-Fix-Quantize-On-Standalone-Gear) |
| Beat FX | Tempo-synced effects (echo, filter, etc.) defaulting to the track BPM ("BPM Auto"). | [DDJ-FLX4 manual](https://docs.pioneerdj.com/Manuals/DDJ_FLX4_DRI1804A_manual/?Page=69) |
| Crossfader FX (djay) | The crossfader runs a whole canned transition (filter, echo, EQ swap) instead of a plain volume fade; can override sync mode. "Tempo Blend" ramps tempo across the fader. | [djay crossfader fx](https://help.algoriddim.com/user-manual/djay-pro-mac/dj-tools/effects/crossfader-fx), [release notes](https://www.algoriddim.com/djay-pro-mac/releasenotes) |
| Neural Mix crossfaders (djay) | Stem separation; per-stem crossfaders and "EQ crossfaders" swap e.g. drums/bass between decks independently. Only on local files (not streaming). | [Neural Mix crossfaders](https://help.algoriddim.com/user-manual/djay-pro-mac/neural-mix/crossfaders), [EQ crossfaders](https://help.algoriddim.com/user-manual/djay-ios/neural-mix/eq-crossfaders), [community](https://community.algoriddim.com/t/automix-neural-mix-transition-type-keeps-going-back-to-automatic/26199) |
| Automix | App picks transition points and type; manual "Mix Now" uses the crossfader FX instead. | [community](https://community.algoriddim.com/t/transition-fx-automix-vs-mix-now/32467) |
| Camelot key matching | Keys coded 1–12 A (minor) / B (major). Safe moves from 8A: 8A, 7A, 9A, 8B. A guide, not a guarantee. | [Mixed In Key](https://mixedinkey.com/workflows/how-to-use-the-camelot-wheel/), [Harmonic mixing](https://en.wikipedia.org/wiki/Harmonic_mixing) |

## What breaks beginner mixes (and the guardrail)

1. **Trainwrecks (beats drift)** → always-on sync to a grid; tempo slider hidden. Second deck adopts master BPM (ratio ≤ ±8% plays normally; outside that, warn and offer half/double-time).
2. **Starting off-phrase** → actions (start deck, transition, cut) quantized to the next phrase boundary (8 bars / 32 beats in 4/4 dance music), not just the beat.
3. **Two basslines/kicks at once (mud)** → bass is never on both decks: the transition swaps lows at one moment (an "EQ swap") rather than letting the user stack them.
4. **Key clash** → key detection + Camelot compatibility; key lock (time-stretch without pitch shift) always on; optional auto key shift by ±1 semitone when that makes the pair compatible.
5. **Volume jumps** → loudness-normalize tracks on load; channel gain hidden.
6. **Effect abuse** → FX only via beat-synced macros with fixed wet ranges; no raw parameters.

## Recommended beginner control set

**Merged**
- One **Transition fader** (the crossfader) drives a macro: mids/highs crossfade equal-power, **lows swap at the midpoint** (hard bass swap), plus an optional high-pass sweep on the outgoing deck. Equivalent to djay Crossfader FX/EQ crossfader.
- One **Filter knob** per deck (low-pass left, high-pass right, flat center) replaces the 3-band EQ.
- One **FX button** per deck with 3 presets (echo out, filter build, wash), beat-synced, auto-dry when released.

**Locked (always on, not shown)**
- Sync + phase lock, key lock, quantize to phrase for play/cue/transition, loudness normalization, limiter on master.

**Automated**
- Beatgrid, BPM, key and phrase analysis on load.
- **Auto transition** button: plays a 16- or 32-beat transition from the next phrase boundary of the outgoing deck, moving the Transition fader for you (user can grab it mid-way).
- Next-track suggestion ranked by Camelot compatibility, then BPM closeness (±6%), then energy.
- Auto key shift ±1 semitone when it makes the pair Camelot-compatible.

**Hidden**
- Tempo/pitch fader, 3-band EQ, channel gain, manual grid edit, raw FX parameters, cue headphone routing (advanced mode can reveal them later).

**Tips (fire once each, dismissible)**
| When | Tip |
|---|---|
| Second track loaded with incompatible key | "These keys clash. Try a suggested track, or we'll shift it a semitone." |
| BPMs differ > 8% | "Big tempo gap: this one will sound stretched. Pick a closer BPM or use half-time." |
| User grabs Transition fader outside the last 8 bars of a phrase | "Transitions sound best on a new phrase. Wait for the countdown." (show a phrase countdown) |
| Outgoing track has < 32 beats left and no transition started | "Track ending: start the transition now." |
| Both decks at full volume > 1 phrase | "Two full tracks at once gets muddy. Finish the fade." |
| Vocals detected on both decks during overlap (if stems available) | "Two vocals overlap. Filter one out." |
| First FX press | "Effects follow the beat. Release on the drop." |

## Open items
- Stem separation (Neural Mix-style vocal clash avoidance) is heavy in the browser; treat as later.
- Track sourcing/licensing is tracked in #14.
