---
tags: [handoff, recordings, status]
---
# Handoff: where the work stands (2026-11-24, updated 2026-11-27)

**Part of:** [[MAP]] · [[QAIDA-BUILD]] · [[docs/recordings/letters-build-record|The letter names, recorded]] ·
[[docs/recordings/sounds-build-record|The sounds with zabar, zair and paish]] · [[docs/recordings/27-nov-recordings|The 27 Nov recordings]]

Written when the old PC was sold, so cloud sessions (instructed from the user's phone) and the new PC start from here.
The repo is public: nothing private belongs in this file.

## 2026-12-03: the backend has begun

- The user: *"please build the backend … pick a place holder and start building"*. **Phases A and B are built**
  ([[docs/architecture/10-roadmap|roadmap]]): `node tools/check-all.js` runs all 29 checks in about 30 s,
  `.github/workflows/ci.yml` runs it on every push, and `server/` is the API skeleton (`node server/main.js --dev` →
  `http://localhost:8780/`, the pages and `/api/v1/health` on one origin). ADR-0003, 0004 and 0005 accepted.
- **Placeholder:** the working name *Alif to Ayah*, `https://alif-to-ayah.example`. The real name is one setting.
- **Phase C is built too:** `site/contact/` ("Send an email" on the landing page) and the footer form both send to
  `POST /api/v1/enquiries`; the enquiry is saved and the teacher's alert is printed in the terminal (a real email
  provider comes with the domain, phase G). Every line on the contact page has its text field (`words-options.js`).
- **Phase D is built too:** `site/account/`: sign in with an emailed link (printed in the terminal locally), learners,
  "Download my data", "Delete my account". Nothing links to it yet (the user's call, once phase E syncs progress).
- **Phase E's server half is built:** progress events in, totals out (`server/modules/progress/`), every rule of the
  sync note tested. **Next:** the Qaida's half (the outbox in `shell.js`, `sync.js`, linking a device on the Qaida
  home): it touches every lesson, so it waits for the user's look; every lesson check must pass unchanged.
- Map of everything: [[docs/roadmap.canvas|the road map board]].

## 2026-11-27: one workspace again, on the new PC

- **Everything is merged into `qaida-home-and-lesson-1-fixes`:** the old PC's last backup (`old-pc-backup`, nothing new in
  it), the cloud session's new-PC setup (`claude/blissful-carson-2ofqoo`: worm rules lifted, `setup-pc.ps1`), and the
  October cloud fix that was never merged (`…-gpo3q6`: lessons 1–14 say "Lesson N of 29", and the interim accessibility
  audit). All 26 check scripts pass. `main` is untouched, so the live site has not changed.
- **The working copy is `F:\Claude\quran-website`**, which is also the Obsidian vault (open the folder as a vault; `MAP.md`
  is the hub). The other clone on `C:` has nothing that is not on GitHub.
- **New recordings:** eight files from the teacher, 27 Nov, each a pass through the alphabet spelled hijje style
  ("Alif zabar a"). Measured, not yet cut: [[docs/recordings/27-nov-recordings|The 27 Nov recordings]].
- **Sound quality:** every recording measured for what is inconsistent, and a sound lab (`tools/sound-lab.html`) to
  compare sound options and ease the hiss by ear; the site is unchanged until the user picks:
  [[docs/recordings/sound-quality|Sound quality and the sound lab]].

## Branch and site

- Work lives on the branch `qaida-home-and-lesson-1-fixes`. Netlify publishes `main` only
  (myqurann.netlify.app), so none of the recordings are live until the user asks for the branch to be merged.
- Qaida build: step 10 (the recordings) is under way; next is step 11 (finish screen). See `QAIDA-BUILD.md`.

## The recordings (teacher's voice, consent given for the public site)

- Originals: `recordings-inbox/19 Nov audios 4 files/` (letter names, zabar, zair, paish as `.m4a`) and the October
  WhatsApp clip. The folder is git-ignored; these files were force-added. Decoded WAVs are not in git.
- **On the site** (`site/qaida/audio/`, listed in `manifest.json`): 29 letter names, 77 of 87 sounds with zabar/zair/paish,
  and the six mark names (zabar, fatha, zair, kasra, paish, damma). All softened at **Gentle**, 22.05 kHz mono WAV.
- **Held back, not on the site, waiting for the user's ear:** zabar dha, ra, za, ʾa; zair mi, ni; paish ẓu, lu, nu
  (long vowels, a whispered one, a run-together pair). Marked `"hold"` in the cut lists.
- **Needs a new take from the teacher:** zabar ʿa (no clean take) and za.
- Choices made for the user, open to change: Gentle softening; the second Laam and second Yaa in the letter names; the
  first take of ya/yi/yu in the sound files; which take of each mark name (see `mark-name-cuts.json`).

## How to rebuild or change them

```
powershell -File tools/m4a-to-wav.ps1 "<file>.m4a" "<file>.wav"      # Windows only: decode with Windows' own decoder
node tools/cut-letters.js "<file>.wav" "<cuts>.json" --compare <dir>   # every softening level, for listening
node tools/cut-letters.js "<file>.wav" "<cuts>.json" --site gentle     # into site/qaida/audio/ and manifest.json
```

On Linux (cloud), decode the `.m4a` with any AAC decoder to 16-bit WAV at the file's own rate (44.1 kHz) instead of the
PowerShell script; the cut lists' times are in seconds from the file's start. Take a sound off its hold by deleting its
`"hold"` line and re-running `--site`.

## In the lessons

- Lessons 1–3: tapping a letter says its name.
- Lessons 4–6: "This is zabar." has a Hear it button (the mark's name, in the student's chosen naming). Tapping a marked
  letter on the board spells it hijje style, "Baa, zabar, ba" (`audio.js` `spell`; checked by `tools/qaida-hijje-check.js`).
  The drill still plays the sound alone. Open question for the user: keep spelling on tap, or move it to its own button.
- Words (later lessons) can spell letter by letter from these pieces, but the joined parts need whole-word recordings.

## Checks

`node tools/<name>-check.js` for every `tools/qaida-*check.js` (26 scripts, all passing on 2026-11-20).
