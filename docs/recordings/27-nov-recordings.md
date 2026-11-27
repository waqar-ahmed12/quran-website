---
tags: [recordings, audio, step-10, hijje]
---
# The 27 Nov recordings: the teacher spells each letter, hijje style

**Part of:** [[MAP]] · [[QAIDA-BUILD]] (step 10, the recordings) · [[docs/recordings/sounds-build-record|The sounds with zabar, zair and paish]] ·
[[docs/recordings/letters-build-record|The letter names, recorded]] · [[docs/handoff|Where the work stands]]

*2026-11-27, the user: "i have put a new recordings in here, like alif zabar aa, and alif fatha aa, and others. please have a
look".* Nothing from these is on the site yet. This note is what was found by measuring; the ear comes next.

## What came in

Eight phone recordings, dropped in `More recording/` and moved to `recordings-inbox/27-nov/` (git-ignored, so not on GitHub)
as `27-nov-HHMM.m4a`; their original names are in `original-names.json` there. Each was decoded to WAV with
`tools/m4a-to-wav.ps1` (48 kHz stereo) and measured with the new `tools/segment-recording.js`.

| File | Length | Items | Ends each item on | Probably |
|---|---|---|---|---|
| 07.39 | 70.4 s | 27 | **a** | one naming of zabar ("Alif zabar a") |
| 07.41 | 68.6 s | 28 | **a** | the other naming ("Alif fatha a") |
| 07.42 | 12.0 s | 3 | **a** | three items only: a retake? |
| 07.43 | 58.7 s | 23 | **a** | a fourth "a" file: a second take, or something else |
| 07.46 | 56.5 s | 28 | **i** | zair or kasra |
| 07.47 | 62.9 s | 24 | **i** | the other of the two |
| 07.48 | 57.4 s | 26 | **u** | paish or damma |
| 07.51 | 65.5 s | 23 | **u** | the other of the two |

**How sure:** the vowel is measured on the last voiced moments of every item (where the energy sits: a high first formant
for "a", a strong second one for "i", all low for "u") and checked against the 19 Nov zabar, zair and paish files, whose
vowels are known. The three groups separate cleanly. **Which naming each file uses** (zabar or fatha, zair or kasra,
paish or damma) could not be told apart by measuring, so it waits for the user's ear.

**What an item is:** the teacher says the letter's name, the mark and the sound in one breath ("Alif zabar a"), about 1.3–1.5 s
each, with a pause between letters. Each file is one pass through the 29 letters; a few items hold two letters run
together (amber on the check page), and the first and last items of some files are clicks.

## Why they matter

- **Hijje in the teacher's own flow.** Today a marked tile is spelled by chaining three separate recordings ("Baa", "zabar",
  "ba"). These are the same spelling said naturally, so `audio.js` `spell` could play one whole clip where it has one and
  fall back to the chain where it does not. Six namings × 29 letters = 174 clips, both namings for every mark.
- **Fresh takes of the held sounds.** The 19 Nov set held back zabar's ʿa and za (no clean take) and a few long vowels. The
  sound at the end of each item here may give clean ones; the three-item 07.42 file may be exactly those retakes.

## Listen

`node serve.js`, then `http://localhost:8777/recordings-inbox/check-27-nov.html` (private, on this PC only): every file, every
item with a ▶, the measured vowel, and the items that look like two letters. Play item 3 of each file and say which naming
it uses.

## Next

1. The user names each file (and says what 07.42 and 07.43 are).
2. Write a cut list per file (`<file>-cuts.json`, the 19 Nov format), splitting the run-together items.
3. `node tools/cut-letters.js … --compare` for listening, then `--site gentle` into a new manifest group, and teach
   `audio.js` `spell` to prefer the whole clip. Checks: `tools/qaida-hijje-check.js`.
