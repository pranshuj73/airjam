# CC0 instrument & drum sample sources

Resolves research ticket #2. Question: which drum one-shot and melodic sample sets can airjam bundle as default kits under CC0 or another permissive license (bundlable, stream-safe)? Checked 2026-11-29 against each repo's LICENSE, README, and GitHub license metadata.

## TL;DR

- **Safe to bundle:** VCSL (CC0), Virtuosity Drums (CC0), uzu-drumkit (Unlicense), and the CC0 repos under the sfzinstruments org (Karoryfer / Versilian).
- **Bundlable if we credit the author:** Salamander Grand Piano (CC-BY 3.0). Mridangam is CC-BY-SA 4.0 (share-alike), so skip it.
- **Do not bundle:** Dirt-Samples and tidal-drum-machines. Neither has a license, and their provenance is unknown or they are recordings of commercial drum machines.
- Strudel's code is AGPL-3.0. That covers its code only; each sample bank has its own license, listed below.

## Strudel banks, one by one

Strudel's default samples are loaded from `felixroos/dough-samples`, which pulls in: tidal-drum-machines, piano, Dirt-Samples, EmuSP12, vcsl, mridangam ([dough-samples README](https://github.com/felixroos/dough-samples)).

| Bank | License (primary source) | Bundle? |
|---|---|---|
| VCSL (Versilian Community Sample Library) | CC0-1.0. "no royalties, no credit, no special terms", commercial use OK ([LICENSE/README](https://github.com/sgossner/VCSL)) | **Yes** |
| piano (Salamander Grand Piano V3, Alexander Holm) | CC-BY 3.0 ([dough-samples README](https://github.com/felixroos/dough-samples); [sfzinstruments/SalamanderGrandPiano README](https://github.com/sfzinstruments/SalamanderGrandPiano)) | Yes, with attribution |
| mridangam (Arthur Carabott 2022) | CC-BY-SA 4.0 ([dough-samples README](https://github.com/felixroos/dough-samples)) | No (share-alike) |
| Dirt-Samples | No license file and no GitHub license. Issue "Add a license" is still open, and the maintainer says: "A lot of them have unknown provenance. Tidying them up would probably involve removing most of them." ([tidalcycles/Dirt-Samples#19](https://github.com/tidalcycles/Dirt-Samples/issues/19)) | **No** |
| tidal-drum-machines (incl. EmuSP12.json, which points into it) | No license file and no GitHub license ([geikha/tidal-drum-machines](https://github.com/geikha/tidal-drum-machines), formerly ritchse). These are samples of commercial machines (Roland TR-808/909, Boss, etc.) | **No** |
| uzu-drumkit (tidalcycles) | Unlicense ([LICENSE](https://github.com/tidalcycles/uzu-drumkit)). A small electronic kit that already ships a `strudel.json` | **Yes** |
| Other repos linked from Strudel (yaxu/clean-breaks, spicule, etc.) | yaxu/clean-breaks has no license metadata. Clean-breaks are drum breaks, which have their own copyright problems | No (would need checking one by one) |

## Other permissive sources

- **sfzinstruments org (GitHub).** These repos are tagged CC0-1.0 ([search](https://github.com/search?q=org%3Asfzinstruments+license%3Acc0-1.0&type=repositories)):
  - Drums: virtuosity_drums, karoryfer.big-rusty-drums, karoryfer.swirly-drums, karoryfer.unruly-drums, body_percussion
  - Keys: Osiris_Piano, karoryfer.scarypiano
  - Bass: karoryfer.black-and-blue-basses, growlybass, meatbass, ergo, big-little-bass, dsmolken.double-bass, sneakybass
  - Guitar: emilyguitar, shinyguitar, black-and-green-guitars, ganjo
  - Winds: bear-sax, weresax, war-tuba
  - Synth: karoryfer.cowsynth

  All are SFZ + WAV and multi-sampled, so they are large. We would need to cut each down to one sample per pad.
- **jRhodes3c (sfzinstruments).** Custom license: free to use as an instrument, but distributing the samples themselves in an application has restrictions ([LICENSE](https://github.com/sfzinstruments/jlearman.jRhodes3c)). Not bundlable without permission.
- **Synthesized sounds.** Synth, bass, and 808-style drums can be generated at build time or at runtime with WebAudio. Those sounds belong to us outright, which sidesteps licensing entirely.

## Formats & size

- VCSL: WAV at 44.1/48 kHz, 16/24-bit, about 20–75 MB per instrument raw; SFZ is in the releases ([README](https://github.com/sgossner/VCSL)). Strudel's `vcsl.json` already points at a curated subset of single notes.
- Salamander: the Strudel copy is 8th-velocity MP3s, one every few semitones (`piano.json`). That is small enough to ship.
- airjam uses one key per fixed pad, so we need about 10–30 one-shots per kit. Trim them to short mono or stereo files and encode as Opus/MP3, which should keep each kit to a few MB.

## Recommended starter set

1. **Drums (acoustic):** Virtuosity Drums (CC0) kick, snare, hats, toms, crash, ride, plus VCSL percussion (CC0).
2. **Drums (electronic):** uzu-drumkit (Unlicense), plus our own WebAudio-synth 808/909-style hits. Do not use tidal-drum-machines.
3. **Keys:** VCSL keys/mallets (CC0), or Osiris Piano (CC0). Salamander (CC-BY) is an option if we add a credits file.
4. **Bass:** karoryfer.growlybass or black-and-blue-basses (CC0).
5. **Synth:** karoryfer.cowsynth (CC0), or generated in-house.
6. Keep a `CREDITS`/`LICENSES` manifest per kit, even for CC0 sounds.

Before shipping, confirm the LICENSE file in each chosen sfzinstruments repo. This research relied on GitHub's license tag for those repos and did not open each LICENSE file.
