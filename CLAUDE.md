# Quran landing page

**Start here:** read `WEBSITE-BUILD.md` (current build instructions), then `PLAN.md` and
`design-system/quran-landing/MASTER.md`. Where they conflict, `WEBSITE-BUILD.md` wins.

## Where this runs (one workspace, 2026-11-27)

- **The one working copy is `F:\Claude\quran-website`** on the new PC. It is also the Obsidian vault (`MAP.md` is the
  hub). The older clone in the user folder on `C:` and the old PC's copy are not used any more.
- **Branch:** work lives on `qaida-home-and-lesson-1-fixes`; cloud sessions on GitHub (`waqar-ahmed12/quran-website`)
  use the same branch. Netlify publishes `main` only, so nothing here is live until the user asks for a merge to `main`.
- Where the work stands: `docs/handoff.md`.

## This PC (new, clean — set up 2026-11-26)

- The old PC had a worm (Grenam/Renamer, 2026-09-13) and was sold. This is a **new, clean PC**, so those rules no longer
  apply. Python, `pip`, Git Bash and the Bash tool are fine to use. Older notes in `PLAN.md`/`WEBSITE-BUILD.md` about
  the worm describe the old PC only.
- Tools: Git, Node.js LTS, Python 3. To set them up, run `setup-pc.ps1` (see `WEBSITE-BUILD.md` §0).
- Never use `dangerouslyDisableSandbox`.
- Keep saving images as PNG or WebP (the existing assets are, and the pipeline expects it).

## Working with the user

- Build one phase at a time (order in `WEBSITE-BUILD.md`, §7) and get sign-off before the next.
- At a PC, the user prefers to run scripts themselves and paste the output: save the script, give one copy-paste command.
  From the phone they can't: run it yourself.
- **The user teaches by spelling out (hijje):** "Kaaf zabar ka, Taa zair ti: kati, Baa zabar ba: katiba". Keep recordings in
  separate pieces (letter name, mark name, sound) so the site can chain them; record whole words, never stitch syllables.
- **Recordings and their sound:** read `docs/recordings/sound-quality.md`. One chain, `tools/voice-dsp.js`, makes every
  clip (the sound lab and `tools/cut-letters.js` share it); a phone that records two microphones is never mixed to one.
- **Qaida work:** read `QAIDA-BUILD.md` (steps, skills, decisions) and `QAIDA-CONTENT.md`. End every reply about the
  Qaida with one line: current step, its skills, next step (the user asked, 2026-09-14).
- **Building Lesson 2 (step 4)?** Read `docs/lesson-2/` first — the full specification, `README.md` in that folder
  says the order. `docs/lesson-2/09-going-in-order.md` changes the whole Qaida, not just that lesson.
- Preview with `node serve.js` → `http://localhost:8777/site/` (launch config "site"; "site-2" is the same on 8778, for when
  another chat holds 8777). The API and the pages together: `node server/main.js --dev` → `http://localhost:8780/`
  (launch config "api").
- **Every check at once:** `node tools/check-all.js` (the lessons, the note links, the server tests; about 30 s).

## Site rules (security and speed, 2026-10-08)

- `site/_headers` sets a strict Content-Security-Policy, enforced by Netlify and by `serve.js` alike. Nothing loads from
  another site: fonts are in `site/fonts/` (`tools/self-host-fonts.js`). After editing or adding any inline `<script>`
  in a page, run `node tools/csp-hashes.js`, or the browser blocks it.
- A new page copies its `<head>` from an existing one: `fonts/fonts.css`, the font preloads and `prefetch.js`.
- Hero frames are cached for a year: after changing any frame file, bump `FRAMES_V` in `site/main.js` and the `?v=` in
  `site/index.html`'s preload.
- **Backend, database, accounts, sync, deployment, or anything across the whole system:** read
  `docs/architecture/README.md` first. It has the design, the build phases (A–I, `10-roadmap.md`) and the decision
  records (`decisions/`). Don't contradict an ADR; write a new one that supersedes it. When a phase is built, update the
  roadmap's status and `architecture.canvas` in the same sitting.
