# Rules for generating good-sounding chord sets

Research for issue #13 (training wheels mode). The question: which rules produce 16 pads of chords that all sound good together, grouped into vibes (chill, dark, happy, hype), with smooth voice leading, and which JS library can do the work.

## Answer in brief

1. **Pick one key and use only its diatonic chords.** Chords built from one scale share notes, so any order of them sounds consonant. Tonal's `Key.majorKey` / `Key.minorKey` returns them directly.
2. **Fill 16 pads with 7 degrees × 2 colours (triad + seventh) plus 2 spares** (for example the tonic an octave up, or a sus2/add9 tonic). Leave out the diminished chord (vii° in major, ii° in minor); it is the one diatonic chord that sounds tense on its own.
3. **Set a vibe by choosing a mode and a progression, not by adding chromatic chords.** Major = happy, minor (Aeolian) = dark, major with maj7/add9 colours at a slow tempo = chill, minor or Mixolydian loops with power-chord or triad voicings at a fast tempo = hype.
4. **Voice every pad within a fixed range and lead voices with `Voicing.sequence`** so neighbouring pads move each voice only a few semitones.
5. **Use tonal (`tonal` on npm, packages `@tonaljs/key`, `@tonaljs/progression`, `@tonaljs/voicing`).** It covers all three steps.

## 1. Diatonic chord pool

Tonal's `Key.majorKey("C")` returns ([source][key]):

- `triads`: `C Dm Em F G Am Bdim`
- `chords` (sevenths): `Cmaj7 Dm7 Em7 Fmaj7 G7 Am7 Bm7b5`
- `chordsHarmonicFunction`: `T SD T SD D T D` (tonic, subdominant, dominant)
- `chordScales`, `secondaryDominants` and related fields

`Key.minorKey("C")` returns `natural`, `harmonic` and `melodic` objects with the same shape. Natural minor triads: `Cm Ddim Eb Fm Gm Ab Bb` ([source][key]).

Rules for the pool:

- **Keep to one key per grid.** Every chord is then made of the same seven notes, so no pair clashes.
- **Drop diminished and half-diminished chords** (`Bdim`/`Bm7b5` in major, `Ddim`/`Dm7b5` in minor) from training wheels mode. They are unstable on their own.
- **Harmonic-minor V (major or dominant seventh, e.g. `G7` in C minor) is the one safe extra** for dark sets. It gives a strong pull home. It is in `Key.minorKey(t).harmonic.chords`.
- **Use `chordsHarmonicFunction` to lay out the grid:** tonic chords on one row and dominant chords on another, so any row or column a user plays forms a sensible progression.

Suggested 16-pad layout (one key):

| Row | Pads |
|---|---|
| 1 | I triad, IV triad, V triad, vi triad |
| 2 | I7/maj7, IV maj7, V7, vi7 |
| 3 | ii, iii, ii7, iii7 |
| 4 | I add9 or sus2, IV add9, V sus4, I one octave up |

Rows 1 and 2 by themselves play I–V–vi–IV in any order, so they are the safest pads.

## 2. Vibe-labelled progressions

`Progression.fromRomanNumerals(tonic, numerals)` turns Roman numerals into chord symbols: `fromRomanNumerals("C", ["I","vi","ii7","V7"])` → `["C","Am","Dm7","G7"]` ([source][prog]). A lowercase numeral is minor, and `V7/V`-style applied chords nest. Store vibes as numerals so that they work in any key.

The progression patterns below are standard common-practice and pop patterns (not taken from the tonal docs):

| Vibe | Mode | Progressions (numerals) | Colour and voicing |
|---|---|---|---|
| happy | major | `I V vi IV`, `I IV V IV`, `I vi IV V` | Plain triads, bright register (C4–C5) |
| chill | major or Dorian | `Imaj7 vi7 ii7 V7`, `ii7 V7 Imaj7`, `IVmaj7 iii7 vi7` | Sevenths and add9, `spacing: "open"`, low velocity |
| dark | natural or harmonic minor | `i VI III VII`, `i iv v i`, `i VI iv V` (harmonic V) | Minor triads or m7, lower register (C3–C4) |
| hype | minor or Mixolydian | `i VII VI VII`, `I bVII IV I`, `vi IV I V` | Triads or power chords (root + fifth), `voices: 3`, root bass |

Note: `bVII` is outside the major key. Only allow it in a Mixolydian vibe, where it is diatonic. A Mixolydian pool can be taken from the relative key, such as G Mixolydian = the notes of C major.

## 3. Voicing and voice leading

`@tonaljs/voicing` ([source][voicing]):

- `Voicing.get(chord, opts)` returns the best single voicing. Options include `voices`, `range`, `bass` (`"none" | "root" | "external"`), `spacing` (`"close" | "open" | "drop2" | …`), `anchor` and `previous`.
- `Voicing.sequence(chords, opts)` returns one voicing per chord, choosing the path with **the least total voice movement**. `maxLeap` caps how far each voice moves, in semitones.
- `Voicing.analyze(notes)` reports the span and spacing, which is useful for tests.
- The README says that the dictionary form (`Voicing.get("Dm7", ["C3","C5"])`) is deprecated and will be removed in tonal 7, so use the options form.

Rules for airjam:

- **Fix one range for each grid** (e.g. `range: ["C3","C5"]`) so that no pad jumps register.
- **Voice each row with `Voicing.sequence(rowChords, { voices: 4, maxLeap: 4 })`.** Neighbouring pads in a row then share common tones and move by step.
- **Voice the vibe progressions with `Voicing.sequence` too.** Pads tapped in order will then sound like a played progression rather than block chords jumping around.
- **Add a separate root bass (`bass: "root"`) only to hype sets.** In the other sets low close intervals sound muddy, and the default `lowIntervals: true` already filters those out.

## 4. Libraries

- **tonal** (`npm i tonal`): key, chord, progression, voicing. It does everything in this note and is the recommendation.
- Alternatives were not checked in this pass. Tonal alone covers what is needed.

## Open points

- The vibe-to-mode mapping is a design convention, not a theory rule. Test it with users.
- The exact `Voicing.sequence` output varies by tonal version, because the README notes that the rule-based behaviour replaced dictionaries. Pin the version and snapshot-test the generated kits.

## Sources

- [key]: https://github.com/tonaljs/tonal/blob/main/packages/key/README.md
- [prog]: https://github.com/tonaljs/tonal/blob/main/packages/progression/README.md
- [voicing]: https://github.com/tonaljs/tonal/blob/main/packages/voicing/README.md

[key]: https://github.com/tonaljs/tonal/blob/main/packages/key/README.md
[prog]: https://github.com/tonaljs/tonal/blob/main/packages/progression/README.md
[voicing]: https://github.com/tonaljs/tonal/blob/main/packages/voicing/README.md
