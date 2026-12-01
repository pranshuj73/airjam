# How DJs mix: rig, software, technique

Research for issue #15. Question: what makes up a DJ rig, what DJ software adds on top, and how tracks actually get mixed. The goal is to rank features by how essential they are to a basic good mix, as input for an airjam DJ mode.

## TL;DR

- **The minimum for a good mix:** two decks, a per-channel volume fader (or a crossfader), tempo matching (manual pitch or **sync**), a play/cue button, and a **3-band EQ**, mostly used for the bass swap. Everything else just adds polish.
- **Software has made beatmatching mostly automatic.** BPM and beatgrid analysis plus a Sync button keep the decks locked. Key lock stops a tempo change from changing the pitch. Quantize snaps cues and loops to the beat. That leaves phrasing (when to start a transition) and EQ/filter moves as the actual skill.
- **For airjam:** build sync and quantize in from the start, and put the hand gestures on the crossfader, a bass-swap/EQ control and a filter knob. Hot cues and loops are good second-tier features, and FX come third.

## Ranked features (for a basic good mix)

| Rank | Feature | Why |
|---|---|---|
| 1 | Two decks + play/cue | You need a track playing and the next one queued. |
| 2 | Channel faders / crossfader | Bring the incoming track in and take the outgoing one out. |
| 3 | Tempo match (pitch fader or Sync) | If the beats aren't aligned, the mix trainwrecks. Sync does this for you. |
| 4 | 3-band EQ (bass swap) | Two basslines playing together sound muddy, so you swap the lows. |
| 5 | Phrase-aware start (beatgrid + quantize) | Start the next track on a 16- or 32-beat phrase boundary. |
| 6 | Filter (one-knob HPF/LPF) | The easiest transition that still sounds smooth. |
| 7 | Headphone cue / pre-listen | Lets you prepare the next track without the crowd hearing it. Less important when sync is on. |
| 8 | Key lock / master tempo | Keeps vocals from going "chipmunk" when you change tempo. |
| 9 | Hot cues | Jump straight to the drop or intro. |
| 10 | Loops (auto/beat loops) | Stretch an intro or outro so the transition can run longer. |
| 11 | Beat FX (echo, reverb, delay) | Cover an exit or a cut. |
| 12 | Jog wheel (nudge/scratch) | You need it for manual beatmatching. Sync mostly replaces it. |
| 13 | Harmonic key matching | Cuts down on clashing. Nice to have. |

## Findings

### The rig
- **Mixer channel:** trim/gain, 3-band EQ (Hi/Mid/Low), a channel fader, a crossfader, and headphone CUE with a cue/master mix knob. Pioneer DJM mixers also add a one-knob "Color FX" filter and Beat FX synced to BPM. [DJM-S11 / DJM-900NXS2 manuals, AlphaTheta](https://www.pioneerdj.com/en/support/documents/)
- **Deck (CDJ):** play/pause and CUE (back-cue to a stored point), a jog wheel (nudge when touching the side, scratch or search on the top), a tempo slider with ranges of ±6/10/16/wide %, Master Tempo (key lock), Beat Sync, hot cues, and auto beat loops. [CDJ-3000 operating instructions](https://www.pioneerdj.com/en/support/documents/cdj-3000/)
- Mixxx documents the same controls in its software UI: the deck's tempo/pitch slider, sync, key lock, and the mixer's EQ, gain, crossfader and PFL (headphone cue). [Mixxx manual: Interface](https://manual.mixxx.org/2.4/en/chapters/user_interface)

### What software adds
- **Track analysis:** BPM, beatgrid, key and waveforms. [rekordbox manual](https://rekordbox.com/en/download/#manual), [Mixxx: Library/analysis](https://manual.mixxx.org/2.4/en/chapters/library)
- **Sync:** matches tempo and phase to a leader deck. Mixxx describes leader/follower "sync lock". [Mixxx manual: Sync](https://manual.mixxx.org/2.4/en/chapters/djing_with_mixxx#sync-lock), [Serato DJ Pro manual: Sync](https://support.serato.com/hc/en-us/articles/360000437495)
- **Quantize:** snaps cues, loops and hot-cue jumps to the nearest beat. [Mixxx: Quantize](https://manual.mixxx.org/2.4/en/chapters/djing_with_mixxx), [Traktor Pro manual](https://www.native-instruments.com/en/products/traktor/dj-software/traktor-pro-4/)
- **Hot cues, saved loops and beat jump:** saved per track. Each software has its own count; Serato and rekordbox both offer 8 per track. [Serato DJ Pro manual](https://serato.com/dj/pro/downloads), [rekordbox manual](https://rekordbox.com/en/download/#manual)
- **Key lock and key detection:** used for harmonic mixing, with Camelot/Open Key notation shown in the library. [Mixxx: Key detection/harmonic mixing](https://manual.mixxx.org/2.4/en/chapters/djing_with_mixxx#harmonic-mixing)
- **Stems:** real-time separation into vocals, drums, bass and other, used for acapella-over-instrumental mixes. Examples are Neural Mix in djay, Stems in Serato and Stem separation in rekordbox. [djay Neural Mix](https://www.algoriddim.com/neural-mix), [Serato Stems](https://serato.com/dj/pro/stems)
- **Automix:** djay's Automix AI picks transition points and runs EQ/filter transitions automatically. Mixxx's Auto DJ crossfades between playlist tracks. [djay Automix](https://help.algoriddim.com/), [Mixxx: Auto DJ](https://manual.mixxx.org/2.4/en/chapters/djing_with_mixxx#auto-dj)

### How a mix is done (the Mixxx manual's "DJing with Mixxx" walkthrough)
1. **Beatmatch:** set the incoming track's tempo to match the playing one, either by ear with the pitch fader and jog nudge or with Sync, and pre-listen in headphones. [Mixxx: Beatmatching](https://manual.mixxx.org/2.4/en/chapters/djing_with_mixxx#beatmatching-and-mixing)
2. **Phrase:** dance music is built in 4/8-bar phrases (16 or 32 beats). Start the incoming track so that its intro lines up with the outgoing track's outro or breakdown, so the structural changes land together. Not verified from a vendor manual; this is common practice. rekordbox's "Phrase analysis" labels Intro/Up/Chorus/Down/Outro for exactly this purpose. [rekordbox Phrase analysis (manual)](https://rekordbox.com/en/download/#manual)
3. **Transition with EQ:** bring the incoming track in with its lows cut, then **swap the bass** on a phrase boundary (low on the incoming channel up, low on the outgoing channel down), and fade the outgoing track out. [Mixxx: EQ mixing](https://manual.mixxx.org/2.4/en/chapters/djing_with_mixxx#eq-mixing)

### Transition types (simplest first)
- **Cut / drop-swap:** switch instantly on the downbeat with the crossfader. Needs no beatmatching.
- **Fade / blend:** a long volume crossfade plus the bass swap. This is the house/techno standard.
- **Filter sweep:** high-pass the outgoing track out while the incoming track comes in.
- **Echo out:** put a beat-synced echo on the outgoing track and pull its fader. This hides tempo or key mismatches. [DJM Beat FX: Echo](https://www.pioneerdj.com/en/support/documents/)
- **Loop extension:** loop the outro to buy time for a long blend.
- **Stem / acapella:** play the vocals of one track over the instrumental of another.

## Implications for airjam DJ mode
1. Analyse BPM and the beatgrid on load, and make **Sync and Quantize always on**. Hand tracking isn't precise enough for nudging the jog wheel.
2. Core gestures: the crossfader (hand x-position), a combined bass-swap or 3-band EQ control, and a one-knob filter (bipolar LPF/HPF, which maps easily to `BiquadFilterNode`).
3. Start the incoming track on the next phrase boundary (16 or 32 beats) instead of right away.
4. Second tier: hot cues, beat loops, echo-out. Third tier: key lock (needs time-stretching, which is expensive in the browser), harmonic hints, stems.

## Open items
- The vendor manual URLs above point to download/index pages. Section-level deep links weren't checked.
- Key lock in the browser needs a time-stretch AudioWorklet (for example SoundTouch or Rubber Band WASM). Research separately.
