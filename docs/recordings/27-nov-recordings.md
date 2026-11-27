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

| File | Length | Items | Ends each item on | Says (measured, [[docs/recordings/sound-quality\|how]]) |
|---|---|---|---|---|
| 07.39 | 70.4 s | 29 | **a** | **zabar**, sure; the same pass as 07.41 |
| 07.41 | 68.6 s | 30 | **a** | **zabar**, sure; the same pass as 07.39 (one is spare) |
| 07.42 | 12.0 s | 3 | **a** | three items, each opening with a hiss at 7–7.5 kHz: probably retakes of za (closest to 07.43) |
| 07.43 | 58.7 s | 24 | **a** | **fatha**, probably |
| 07.46 | 56.5 s | 26 | **i** | **zair**, sure |
| 07.47 | 62.9 s | 21 | **i** | **kasra**, by elimination (differs from 07.46 as two names do) |
| 07.48 | 57.4 s | 27 | **u** | **paish**, sure |
| 07.51 | 65.5 s | 23 | **u** | **damma**, sure |

**How sure:** the vowel is measured on the last voiced moments of every item (where the energy sits: a high first formant
for "a", a strong second one for "i", all low for "u") and checked against the 19 Nov zabar, zair and paish files, whose
vowels are known. The three groups separate cleanly. **The name** (added later the same day, `tools/audio-report.js`):
within the vowel, which of the two names' 19 Nov takes fits the items better (sure when the gap is 3 or more), and,
inside the 27 Nov session, how alike two files' items are (07.39 and 07.41 match each other at 18.8; every other pair
21 or more). Items are **not labelled with letters**: matching the 19 Nov letter names to these items agreed with their
order only one time in seven (another microphone, names said fast inside a spelling). The ear confirms all of this.

**Two microphones:** this phone recorded stereo from two microphones half a millisecond apart. Mixed, they cancel parts
of the voice. The right channel (the near one) is used everywhere now; the item counts above are from it.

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

`node serve.js`, then **`http://localhost:8777/tools/sound-lab.html`** (the sound lab: every item of every file, with
the sound options and the hiss easer; see [[docs/recordings/sound-quality|Sound quality]]). The first check page,
`recordings-inbox/check-27-nov.html`, still works too.

## Next

1. The user confirms each file's name by ear, picks 07.39 or 07.41, says what 07.42 is, and listens to the two
   candidates for zabar's missing ʿa (07.39 about 42.70–43.06 s, 07.41 about 34.93–35.35 s; in the lab, "Candidates").
2. Write a cut list per file (`<file>-cuts.json`, the 19 Nov format), splitting the run-together items.
3. `node tools/cut-letters.js … --compare` for listening, then `--site gentle` into a new manifest group, and teach
   `audio.js` `spell` to prefer the whole clip. Checks: `tools/qaida-hijje-check.js`.
