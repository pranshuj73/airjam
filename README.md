# airjam

A browser pad instrument you play from your computer keyboard. Record loop layers from the pads and perform over them with your hands at the same time: the webcam tracks your hands, and gestures ride volume, filter, pitch, chords and FX like a DJ.

Design decisions live on the [wayfinder map](https://github.com/pranshuj73/airjam/issues/1). The full spec is in [docs/spec.md](docs/spec.md), and vocabulary is in [GLOSSARY.md](GLOSSARY.md).

## Run it

```sh
pnpm install
pnpm dev        # http://localhost:5173
pnpm test       # unit tests
pnpm build      # production build in dist/
```

Use Chrome or Firefox. The camera needs `localhost` or HTTPS. On Linux, if pads feel laggy, see the latency notes in [docs/research/browser-audio-latency.md](docs/research/browser-audio-latency.md). For example, launch the browser with `PIPEWIRE_LATENCY=128/48000`.

## Playing

airjam is played from the keyboard, and everything else is reachable from it too. **Space is the leader**: press it and a which-key popup lists the next keys (spacemacs style). Pads never turn off in play mode. Press `F1` (or `Space ?`) for every key on one screen.

**Play mode (direct keys)**

| Keys | Action |
|---|---|
| `1 2 3 4 / Q W E R / A S D F / Z X C V` | left grid pads |
| `7 8 9 0 / U I O P / J K L ; / M , . /` | right grid pads |
| `` ` `` (backquote) | play / stop (one key, for performing) |
| `Enter` | record a new layer (1-bar count-in when stopped) / stop recording |
| `Tab` | switch active grid |
| `←` / `→` | pick the left / right grid |
| `↑` / `↓`, `-` / `=` | previous / next instrument (kit) on that grid |
| `Space [` / `Space ]` | queue previous / next scene (launches at the end of the loop) |
| `Backspace` | undo last layer |
| `Shift` + pad | accent: a louder hit, recorded as an accent |
| hold `H` + pad | note repeat at the repeat rate (1/8, 1/8T, 1/16); each repeat is recorded |
| `B` | tap tempo |
| `N` | arpeggiator on/off for the active grid's melodic kit |
| `G` / `T` / `Y` | gesture focus / previous / next live parameter |
| `F1` | keyboard help |

**Leader (Space, then…)**

| Keys | Action |
|---|---|
| `Space` | play / stop |
| `t` `p` `m` `s` `g` `l` `o` | give a panel the keyboard: timeline, pad & kit, mix, scenes, song, live, project |
| `c` | import & chop audio |
| `:` | command palette (fuzzy search over every command) |
| `?` | keyboard help |
| `[` / `]` | queue previous / next scene |
| `r …` | record: `r` record, `f` free loop, `c` click, `t` tap, `=`/`-` tempo, `p` repeat rate, `k` calibrate, `u`/`y` undo/redo layer |
| `x …` | export audio: `t` track/song, `s` scene, `m` stems, `r` resample → chop |
| `f …` | file: `s` save .airjam, `o` open, `n` new project |
| `n …` | new: `s` scene, `d` duplicate scene, `1`–`5` starter grooves |
| `a …` | song: `p` play from the top, `s` stop, `a` add current scene |
| `k …` | key & harmony: `a` arp, `h` hints, `t`/`T` tonic, `s`/`S` scale, `d` sidechain depth |
| `b …` | banks & grids: `g` switch grid, `n`/`p` next/previous bank |
| `v …` | gestures: `f` focus, `p`/`n` previous/next parameter |

**In a panel**: `j`/`k` move between its controls, `h`/`l` adjust the focused one (`H`/`L` ×10), `Enter` or `x` activates it (or starts editing a text field; `Enter`/`Esc` finishes), `g`/`G` jump to the first/last control. `Esc` hands the keyboard back to the pads. `Space` and `` ` `` keep working.

**Timeline** (`Space t`): a cursor sits on the selected layer's grid. `j`/`k` pick the layer, `h`/`l` move a step (the layer's quantize grid, 1/16 when off), `w`/`b` jump a beat, `0`/`$` go to the start/end. `a` adds a hit for the selected pad at the cursor (`A` an accent), `x` deletes the hit under it, `.` toggles its accent, `H`/`L` move it a step, `y`/`p` copy a layer's hits and paste them into another. `m` mute, `s` solo, `q` cycles quantize (1/16 → 1/8 → 1/4 → off), `[`/`]` swing, `-`/`+` volume, `d d` deletes the layer, `u`/`U` undo/redo the last layer.

**Pad & kit** (`Space p`): `h`/`j`/`k`/`l` (or arrows) move the selected pad around its 4x4, `g` jumps to the other grid, `'` then a pad key picks that pad and plays it, `Enter` plays the selected pad (never recorded). On the pad: `-`/`+` gain, `[`/`]` pitch, `<`/`>` pan, `o` one-shot/hold, `c` choke group, `s` sidechain trigger. On the kit: `i` instrument, `M` chord/note mode, `n` arp on/off, `P` arp pattern, `R` arp rate, `J`/`K` previous/next bank.

Panels with their own keys (the status line lists them while the panel has the keyboard):

| Panel | Keys |
|---|---|
| Scenes (`Space s`) | `j`/`k` cursor, `Enter` select (queue while playing), `a` add, `D` duplicate, `r` rename, `x` `x` delete, `1` `2` `4` `8` bars (empty scenes), `n` starter groove picker (`j`/`k`, `Enter`, `n` cancels), `R` resample, `e`/`E` export WAV/stems |
| Song (`Space g`) | `j`/`k` cursor, `J`/`K` move the entry, `a` add the current scene after the cursor, `x` remove, `+`/`-` loops, `Enter` play from the cursor, `s` stop, `e` export |
| Mix (`Space m`) | `h`/`j`/`k`/`l` move over reverb/delay × left/right grid and sidechain, `-`/`=` ±5%, `_`/`+` ±20%, `0`–`9` set 0–90%, `M` full |
| Live (`Space l`) | `j`/`k` parameter, `h`/`l` adjust (`H`/`L` coarse), `c` camera, `f` focus, `1` one-hand, `s` swap hands, `u` GPU, `r` record performance |
| Project (`Space o`) | fields on `j`/`k` + `h`/`l`; `n` rename, `-`/`=` BPM ±1, `_`/`+` ±10, `b` tap, `c` click, `f` free loop, `r` repeat rate, `C` calibrate, `t`/`T` tonic, `s`/`S` scale, `i` hints, `w` save, `o` open, `e` export WAV, `I` import & chop, `N` new |

Long lists (scenes, song) never scroll: they show the rows around the cursor with "↑/↓ N more".

The screen never scrolls: the grids and timeline sit on the left, one side panel at a time on the right (its tab shows its leader key), and a vim-like status line at the bottom shows the mode, the keys you can press, the transport, tempo, key, position, scene and messages.

- **Kits**: two synthesized drum kits, plus melodic kits (keys, pad, strings, organ, supersaw, lead, bass, pluck, electric guitar) in *chord mode* (diatonic chords) or *note mode* (single scale notes).
- **Electric guitar**: three tones (clean, crunch, lead) picked as the kit's instrument. Chord pads strum six-string shapes low to high through one amp, so they sound like a guitar chord rather than a keyboard one. Guitar kits have two extra switches in the kit panel: *Power chords* (root–fifth–octave on every chord pad; plain pads on the low strings, the colour pads an octave up, labelled `I5`, `I5↑`) and *Palm mute* (short, dark, chunky notes). New projects include *Electric guitar (chords)*, *Crunch guitar (power chords)* and *Lead guitar (notes)*, which has a touch of vibrato on held notes.
- **Project key**: pick the key and scale once in the Project panel (`Space o`, or `Space k t`/`k s` to step them). Every melodic kit plays in it, so the two grids can't clash.
- **Hints**: after you play a chord, the chord pads that usually sound good next glow softly. Turn them off with *Hints* in the Project panel or `Space k h`.
- **Arpeggiator**: press `N` (or pick a pattern in the kit panel) and holding a chord pad plays its notes one at a time, in time with the beat. Choose up, down, up-down or random at 1/8, 1/16 or 1/8 triplets. Click a pad to edit its gain, pitch, pan, trigger mode (one-shot / hold) and choke group.
- **Your own samples**: `Space c` (or Project → *Import & chop*). Drop in audio (up to 10 minutes) and drag on the waveform to mark chops. Chops fill a *user kit*, and you can drag a chop chip onto a pad to move it.
- **Scenes and layers**: a track is a list of scenes, and each scene is a stack of same-length loop layers. Layers store pad hits, not audio. Each layer has mute, solo, volume, quantize and swing controls. Swing pushes the off-beat 16ths (on a 1/16 grid) or 8ths (on a 1/4 or 1/8 grid) late for a shuffle; it needs quantize on.
- **Starter grooves**: Scenes → *+ Starter groove…* drops a ready-made pattern (four on the floor, boom bap, trap, lo-fi, or chords + bass) into the current scene as a new layer, using the built-in kits. Jam over it, mute it, or delete it.
- **Mix**: per-grid reverb and delay sends (the delay is locked to the tempo). The master output runs through a limiter and a soft ceiling, so it never clips, live or in exports. New projects start with a little reverb and delay; projects saved before the mix existed keep their sends at zero.
- **Vocals** (Vocals panel, `Space i`; use headphones. `Space r v` records a vocal layer, `Space r s` a take to chop, `Space r m` mic on/off, `Space r n` learns room tone):
  - *Turn mic on*, pick the input, and choose **Clean**: off, browser (its call-style suppression), light (RNNoise, removes fan/hum/room noise and keeps the voice natural) or strong (RNNoise plus a gate between phrases). RNNoise needs the audio device at 48 kHz; otherwise the browser's suppression is used and the panel says so. *Learn room tone* (stay quiet for 2 seconds) sets where the strong gate opens.
  - **Take → chop**: sing freely, stop, and the cleaned, trimmed take opens in the chop editor as a new sample.
  - **New vocal layer**: records a looping vocal into the current scene. If stopped, the transport starts and the first bar counts in. Recording punches in on the next bar line and keeps one take per loop pass until you press *Stop takes* (an unfinished pass is dropped). Pick the take that plays from the layer's list, chop one, or delete the bad ones. *More takes* records again from the same spot. Takes are lined up using your timing calibration plus the mic's latency.
  - Vocals run through their own channel (high-pass, compressor, reverb and delay sends) and are in exports, stems and resamples. A take is tied to its tempo: changing the BPM afterwards doesn't stretch it.
- **Resample**: Scenes → *Resample → chop* bounces one loop of the scene to a new sample and opens it in the chop editor.
- **Song (arrange mode)**: line scenes up in the Song panel, each with a number of loops, then *Play song*. Each scene starts on the bar line after the previous one finishes, and playback stops at the end. Queue a scene by hand mid-song and the song jumps to that scene's next entry and carries on from there; queue one that isn't in the song and arrange mode ends.
- **Editing hits**: in a layer's lane, click empty space to add a hit for the selected pad (Shift-click adds an accent), click a hit to delete it, drag it to move it (snapped to the layer's grid, or 1/16 with quantize off), and Shift-click a hit to toggle its accent. Accents show a white edge.
- **Timing calibration**: press `Space r k` (or click ⏱ in the status line) and tap along to 12 clicks. The median lag of your taps replaces the browser's latency estimate when recorded hits are placed, so they land where you meant them. It is saved per browser, and *Reset* goes back to the estimate.
- **Free first loop**: tick *Free* in the transport bar and record on an empty scene while stopped. There is no click or count-in: your first hit starts the loop, and pressing `Enter` on the next "one" closes it. airjam picks the bar count (1, 2, 4 or 8) and BPM whose 1/16 grid fits your hits best, leaning toward ~110 BPM, quantizes the layer to 1/16 and keeps looping from the moment you pressed `Enter`.

## Gestures

Press **Start camera** in the Live controls panel. Gesture moves are not recorded into layers.

| Left hand (fingers up) | Parameter |
|---|---|
| 1 | volume |
| 2 | filter |
| 3 | pitch (±12 semitones) |
| 4 | chord / key (transposes on the next bar) |
| 5 | reverb + delay |
| fist | release |

The **right hand** sets the selected parameter by how open it is: a closed fist is 0 and a flat open palm is full intensity. **One-hand mode** frees your left hand for the pads: pick the parameter with `T` / `Y` (or click it), and the right hand sets it the same way. The camera view is not mirrored. If left and right come out reversed, tick **Swap hands**.

## Saving and export

- The project autosaves in the browser (IndexedDB). There is one working project.
- File → **Export project (.airjam)** saves a zip with the project and your imported audio. **Open project** loads one, after asking whether to export the current project first.
- Audio export:
  - **Export track (WAV)**: the song arrangement if there is one, otherwise every scene in order twice. Offline render.
  - **Export scene WAV** and **Export stems** (one WAV per layer).
  - **Record performance** in the Live controls panel (WebM, gestures included).

## Layout

```
src/
  audio/engine.ts   buses, voices, choke groups (plain Web Audio)
  audio/synth.ts    built-in drum kits + instruments, rendered offline
  audio/chops.ts    chop slicing, waveform peaks
  audio/fx.ts       delay/reverb returns, per-grid sends, output limiter
  arrange.ts        song order (arrange mode) playback
  grooves.ts        starter grooves
  resample.ts       bounce a scene to a sample
  mix.ts            mix settings → engine
  theory.ts         chord/note sets (tonal.js)
  kits.ts           default kits, pad content
  controller.ts     pads, looper/scenes, live parameters
  gestures.ts       MediaPipe hand tracking → parameter selection and value
  export.ts         WAV render, stems, live recording, .airjam bundles
  store.ts          state + IndexedDB autosave
  ui/               React components
spikes/             throwaway latency and hand-tracking test pages (./serve.sh)
```

## Not yet done

- Built-in kits are synthesized. The CC0 sample sets from [the sample research](docs/research/cc0-sample-sources.md) (VCSL, Virtuosity Drums, Karoryfer…) are not bundled yet. Check each license before adding them.
- Hand-tracking thresholds (150ms finger hold, fist/open-palm ratios `CLOSED_RATIO` / `OPEN_RATIO`) are untested on real hardware. See [#11](https://github.com/pranshuj73/airjam/issues/11).
- Vocal recording is untested with a real mic: take alignment (output/calibrated latency + reported mic latency + RNNoise delay) and the strong-clean gate settings need checking by ear.
