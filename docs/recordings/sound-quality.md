---
tags: [recordings, audio, sound-quality, step-10, de-esser]
---
# Sound quality: what was measured, and the sound lab

**Part of:** [[MAP]] · [[QAIDA-BUILD]] (step 10, the recordings) · [[docs/recordings/27-nov-recordings|The 27 Nov recordings]] ·
[[docs/recordings/sounds-build-record|The sounds with zabar, zair and paish]] · [[docs/recordings/letters-build-record|The letter names]] ·
[[docs/handoff|Where the work stands]]

*2026-11-27, the user: "work hard and look for any inconsistancies, like also give options to make the audio sound with
more quality, like i will compare and listen. also i want that there is option to ease the hisses on seen and what
ever."* Nothing on the site has changed: the user listens in the sound lab first, then picks.

## Listen and pick

`node serve.js`, then **http://localhost:8777/tools/sound-lab.html** (private: the recordings never leave this PC).

- **Sound:** 1 As recorded · 2 On the site now · 3 Clean · 4 Clear · 5 Warm · 6 Studio · 7 Custom. Every one is set to the
  same loudness on its vowel (−20 LUFS), so a louder option never wins for being louder.
- **Ease the hiss** (s, sh, ṣ, z…): Off · Light · Medium · Strong brings every s to the same place against its own
  vowel: about 3, 6 and 9 dB under it (a natural s sits 6–8 dB under; the teacher's sat up to 8 dB over). Every seen
  lands within about 1 dB of the others; thaa, zaa, ḥaa, khaa, qaaf, kaaf and the vowels are never touched.
- **ʿAyn throat:** Off · Shorter (starts 0.1 s before the clear voice) · Softer (the creak 6 dB quieter) · Both
  (shorter, and what is left 4 dB quieter). It acts on the three ʿayn clips; the filter "ʿAyn" shows them, with the two
  candidates for zabar's missing ʿa.
- **Quality:** Full (44.1 kHz) or Small files (22 kHz, what the site uses now). Hear whether the top of an s matters.
- **Blind test** hides the names; **A/B** plays as recorded, then the chosen sound; **★ / P** picks it for that clip;
  **Copy my picks** puts the choices on the clipboard to paste to Claude. Keys: 1–7, Space, A, P, ↑ ↓.
- Filters: Hissy (the s-letters, and the 27 Nov items with the most hiss), Flagged (everything below), each group, each
  27 Nov file.

## What each sound does

All made by one file, `tools/voice-dsp.js`, in the browser and in Node alike, so a pick is exactly what the site gets
(checked: the lab and `tools/cut-letters.js` agree to under 2 steps of 16-bit, which is the dither).

| | Low cut | Hum | Room noise | Room echo | Tone | Session match |
|---|---|---|---|---|---|---|
| Clean | 80 Hz | notched | −12 dB | | | |
| Clear | 90 Hz | notched | −14 dB | −6 dB | −2.5 dB at 220 Hz, +2 dB at 3.8 kHz | |
| Warm | 70 Hz | notched | −12 dB | | +1.5 dB at 220 Hz, −1 dB at 3.8 kHz, −2 dB from 9 kHz | |
| Studio | 90 Hz | notched | −16 dB | −8 dB | −2 dB at 220 Hz, +1.5 dB at 3.8 kHz, +1 dB from 9 kHz | yes |

- **Room noise:** a Wiener filter with the decision-directed estimate (Ephraim and Malah), learned from each recording's
  own room tone; it never goes deeper than the setting. Measured in a real pause: the room fell from −58 to −70 dBFS
  with Clean, the vowel unchanged.
- **Room echo:** late reverberation predicted from 50 ms earlier (Lebart's model), using each room's measured echo time.
- **Hiss** (worked out and measured by the session "Audio hiss removal and engineering", 2026-11-27): each frame's hiss
  (K-weighted, 1.8–12 kHz) against the clip's own vowel. Only frames that are more hiss than voicing, centred above
  2.5 kHz (an s, sh, ṣ or z, never the friction of ḥaa or khaa) and in a run of 40 ms or more (never a t or k burst).
  Everything from 1.8 kHz up goes down evenly, so an s keeps its exact shape: seen's centre stays near 6–7 kHz (sheen's
  is near 3), so it still sounds like seen. Light brings it to 2 dB under the vowel, Medium 5, Strong 8 (at most 10,
  14 and 18 dB down). It also eases other long hisses a little: the f in fu, the y in yi, ṭi's release.
- **ʿAyn throat:** the "throat action" is creaky voice at ʿayn's start (slow pulses, 47–64 Hz, uneven, before the clear
  vowel), so it is a matter of time, not an EQ. Clear voice begins 205 ms into the name ʿAyn, 390 ms into ʿi and 260 ms
  into ʿu (`clearFrom` in the cut lists). Part of that sound is the letter itself (its pharyngeal shape), so Shorter keeps
  the last 0.1 s of it, and nothing is ever cut to the clear vowel alone. Every version of an ʿayn clip is set to the
  same loudness on its clear voice.
- **Hum:** narrow notches (about 8 Hz wide) only at the harmonics found in that recording.
- **Session match:** pulls 19 Nov and 27 Nov to their average tone (at most 6 dB at any frequency).
- Then: cut and fade as before, the sample rate, one loudness for every clip measured on the vowel (not the hiss), and a
  true-peak limiter at −1 dBTP.

## What is inconsistent (measured)

**The recordings**

1. **The 27 Nov phone recorded two microphones**, half a millisecond apart (19 Nov is one microphone copied to both
   channels). Mixed, they cancel parts of the voice, a hollow sound. The right one is the near microphone (10 dB louder,
   8 dB more voice over room), and every tool now uses it alone (`voice-dsp.js` `bestChannel`).
   `tools/segment-recording.js` had mixed them; it now uses the right one and finds more of the pauses (07.41: 30 items).
2. **More room noise on 27 Nov:** voice over room about 44 dB, against 54 dB on 19 Nov.
3. **Mains hum at 100 Hz** (10–16 dB over the room tone) in zair (19 Nov) and in 07.42, 07.46, 07.48, 07.51; harmonics
   up to 400 Hz in 07.46 and 07.51; 300 Hz in the paish file.
4. **The two sessions differ in tone:** 27 Nov is about 4.6 dB darker in 2.5–6 kHz against the body (another
   microphone). Studio matches them.
5. **Formats:** 19 Nov is 44.1 kHz, 27 Nov is 48 kHz (made into one rate on the way out).
6. **The same voice, a little lower on 27 Nov:** 122 Hz against 106 Hz (2.4 semitones), likely the spelling style.
7. **Rooms:** an echo time of about 0.4–0.5 s in both sessions.
8. **No clipping anywhere**, but 27 Nov peaks reach −0.4 dBFS: no headroom left.

**On the site now** (112 clips, 19 Nov)

9. **The vowels' loudness spans −24 to −18.4 LUFS** (median −20.9). 8 clips are more than 1.5 dB off:
   letters/alif +2.5, fatha/fa +2.4, fatha/sheen +2.0, kasra/sheen +1.8, damma/sheen +1.8, kasra/ghayn −1.6,
   mark-names/kasra −2.0, kasra/seen −3.1. **The hissiest clips were made the quietest:** the old tool counted the hiss
   as loudness, so si and the name "kasra" came out low. The new chain measures loudness on the vowel.
10. **22.05 kHz:** nothing above 11 kHz survives, which is the top of an s.

**The teacher's delivery** (no processing can change these; for the ear, and maybe a retake)

11. **The hiss runs hot** (the s against its own vowel, K-weighted; a natural s sits 6–8 dB under, so the teacher's seen
    is about 10–15 dB hot, likely breath on the microphone): the name "kasra" +7.9, si +6.3, sa +4.0, kasra's sheen
    +2.8, the name Sheen +1.6, su +1.6, the name Seen +1.1, the other sheens +0.3 to +0.6, Hamzah's z 0, the name Ṣaad
    −0.4. 38 of the 183 spelled items of 27 Nov are hotter than 4 dB under. There is no damage from the phone's codec.
    "Ease the hiss" fixes the level; the s itself stays an s.
12. **ʿAyn's "throat action"** is creaky voice before the clear vowel: 205 ms into the name, 390 ms into ʿi (nearly half
    the clip), 260 ms into ʿu. The 27 Nov takes are milder (60–120 ms). "ʿAyn throat" eases it.
13. **Rising at the end, like a question** (over 2.5 semitones): 6 of the zabar sounds, 10 of the zair sounds
    (ba dhal ra ṣad ẓa fa lam meem noon waw), 13 of the paish sounds; the names zabar and paish.
14. **Long short vowels:** zabar dha and za; zair dhi, ri, mi; paish lu, nu (already held off the site for this reason).

**The 27 Nov files** (details in [[docs/recordings/27-nov-recordings|The 27 Nov recordings]])

15. **07.39 and 07.41 are the same zabar pass recorded twice:** their items match each other far more closely than any
    other two files (18.8, against 21.1 and up). One is spare: pick the better take.
16. Which name each file says: 07.39 and 07.41 zabar (sure), 07.43 fatha (probably), 07.42 closest to 07.43, 07.46 zair
    (sure), 07.47 kasra (by elimination: its items differ from 07.46's as much as two names do), 07.48 paish (sure),
    07.51 damma (sure).
17. **Zabar's ʿa, missing on the site, can come from 27 Nov:** the end of "ʿAyn zabar ʿa" in 07.39 (about 42.70–43.06 s)
    and 07.41 (about 34.93–35.35 s), with only 50–60 ms of creak. Both are in the lab ("Candidates"). The three 07.42
    items each open with a hiss at 7–7.5 kHz, so they are probably retakes of za, not ʿa.

## Put a pick on the site

After the user picks (for example Clean, Medium hiss, Full):

```
node tools/cut-letters.js "recordings-inbox/19 Nov audios 4 files/zabar.wav" "recordings-inbox/19 Nov audios 4 files/zabar-cuts.json" --site clean --hiss medium --rate 44100
```

…and the same for `Arabic alphabet.wav` with `letter-cuts.json`, `zair` and `paish`, and `mark-name-cuts.json`. The ʿayn
choice: `--throat shorter|softer|both` (it acts only on the entries with `clearFrom`). A Custom sound:
`--site custom --settings '<what "Copy these settings" gave>'`. Add `--out <folder>` to try it without touching the site. At 44.1 kHz the WAV files are twice the size (about 9 MB for all 112 clips); a compressed format would be a
separate step.

## The tools

- `tools/voice-dsp.js`: the chain (above), loudness (ITU-R BS.1770, checked against its own 997 Hz test), true peak,
  resampling. Checks of it: noise reduction lands within 0.2 dB of its setting, the resampler keeps 1 kHz to 0.001 dB
  and removes what the new rate cannot hold (−117 dB), the limiter holds −1.00 dBTP.
- `tools/audio-report.js`: measures every recording and clip and writes `recordings-inbox/sound-lab/` (run it after new
  recordings: about 4 minutes).
- `tools/sound-lab.html` / `.js`: the lab.
- `tools/cut-letters.js`: the old versions (gentle and so on) are unchanged, byte for byte; the lab's sounds are new.

## Still open

- **The user's ear:** pick a sound, a hiss level, an ʿayn choice and a quality (the lab's picks); say which of 07.39 /
  07.41 to keep, and whether one of the two ʿa candidates can fill zabar's missing ʿa.
- Retakes to ask the teacher for, if the ear agrees: the rising sounds (13), and za (already wanted).
