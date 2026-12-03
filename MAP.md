---
tags: [map]
---
# Project map

Open **Graph view** (Ctrl+G) to see how these notes connect. Add a `[[link]]` in any note and a line appears in the graph.

## Where the work stands
- [[docs/roadmap.canvas|Road map]] - where we are and what is left, all three tracks on one board (2026-12-03)
- [[docs/handoff|Handoff]] - the branch, the site, the recordings, and the move to the new PC (one workspace, 2026-11-27)
- [[CLAUDE|Claude's instructions]] - the rules every session reads first

## Build guides
- [[WEBSITE-BUILD]] - the landing page, phase by phase
- [[PLAN]] - the original plan
- [[QAIDA-BUILD]] - the Qaida: steps, skills, what is built
- [[QAIDA-CONTENT]] - what the Qaida teaches
- [[docs/step-9/README|Step 9 map]]
- [[docs/your-voice/README|Say it and listen back]]
- [[docs/recordings/README|Recordings: openly licensed sources]] - what was found, its licence, and what is still to ask
- [[docs/recordings/how-to-record|How to record on a phone]] - the setup for every recording sitting
- [[docs/recordings/letters-build-record|The letter names, recorded]] (built 2026-11-19) - the 29 names on the site, how they were cut and cleaned, Lessons 1-3 speak
- [[docs/recordings/sounds-build-record|The sounds with zabar, zair and paish, recorded]] (built 2026-11-19) - 77 of 87 on the site, the rest held to be listened to, Lessons 4-6 speak; the marks' names, and letters spelled hijje style ("Baa, zabar, ba")
- [[docs/recordings/sound-quality|Sound quality and the sound lab]] (2026-11-27) - every recording measured for what is inconsistent; the lab to compare sound options, ease the hiss and pick by ear
- [[docs/recordings/27-nov-recordings|The 27 Nov recordings]] (in, measured, not yet cut) - eight passes through the alphabet spelled in the teacher's own flow ("Alif zabar a"), sorted by vowel; which naming each uses waits for the user's ear

## Architecture (how the whole system is built)
- [[docs/architecture/README|Architecture hub]] - the system, frontend, backend, database, API, sync, security, deployment, testing and roadmap
- [[docs/architecture/decisions/README|Decision log]] - why each big choice was made (ADRs)
- [[docs/architecture/architecture.canvas|Architecture board]] - the whole system as boxes and arrows
- [[README|Project README]] - the front door on GitHub

## Second pass (lessons 15-29)
- [[docs/pass-2/README|Pass 2 map]] - [[docs/pass-2/01-what-the-two-scripts-print|what the scripts print]] - [[docs/pass-2/02-page-types-and-questions|page types]] - [[docs/pass-2/03-open-questions|open questions]]
- The **rule page** (born in Lesson 16, reused by 17-22): [[docs/lesson-16/03-the-rule-page|how it is built]] - [[docs/lesson-16/08-build-record|what was built and measured]] - a rule brings a **kit** (Lesson 17 was the second: [[docs/lesson-17/02-build-record|its build record]]; Lesson 18 the third, and the first with the Qur'an's own words, copied and named by reference: [[docs/lesson-18/02-build-record|its build record]]; Lesson 19 the fourth, and the first with **pairs** of words and a question for each part: [[docs/lesson-19/02-build-record|its build record]]; Lesson 20 the fifth, with one question all through and the first whose question is **heard** (`byEar`): [[docs/lesson-20/02-build-record|its build record]]; Lesson 21 the sixth, and the first whose answers are **the word's own letters** (`tapFormat`, one additive change to the engine): [[docs/lesson-21/02-build-record|its build record]]; Lesson 22 the seventh, with two name questions and a word **as it is said at a stop**, composed beside the printed one: [[docs/lesson-22/02-build-record|its build record]])
- The **verse page** (born in Lesson 23, read and never scored): [[docs/lesson-23/01-design|how it is built and what a note may claim]] - [[docs/lesson-23/02-build-record|what was built and measured]] - the words are copied by `tools/fetch-qaida-verses.js` and named by reference; a kit (`fatiha.js`) says which notes a word carries; Lesson 29 will be its second surah
- Where the build stands: [[QAIDA-BUILD]] (step P2 in the step log)

## Lessons
- 2. [[docs/lesson-2/README|Lesson 2 (practice engine)]] (built)
- 3. [[docs/lesson-3/README|Letter shapes]] (built)
- 4. [[docs/lesson-4/README|Zabar]] (built)
- 5. [[docs/lesson-5/README|Zair]] (built)
- 6. [[docs/lesson-6/README|Paish]] (built)
- 7. [[docs/lesson-7/README|Tanween]] (built)
- 8. [[docs/lesson-8/README|Zabar and alif]] (built)
- 9. [[docs/lesson-9/README|Standing harakaat]] (built)
- 10. [[docs/lesson-10/README|Zabar and wow]] (built)
- 11. [[docs/lesson-11/README|Paish and wow]] (built)
- 12. [[docs/lesson-12/README|Zabar and yaa]] (built)
- 13. [[docs/lesson-13/README|Zair and yaa]] (built)
- 14. [[docs/lesson-14/README|Jazam]] (built)
- 15. [[docs/lesson-15/README|Shadda]] (built)
- 16. [[docs/lesson-16/README|Hamza]] (built 2026-09-30, the first rule page) - [[docs/lesson-16/08-build-record|build record]]
  - the notes: [[docs/lesson-16/01-what-it-teaches|01 what it teaches]] - [[docs/lesson-16/02-hamza-and-the-scripts|02 the scripts]] - [[docs/lesson-16/03-the-rule-page|03 the rule page]] - [[docs/lesson-16/04-page-and-wording|04 page and wording]] - [[docs/lesson-16/05-words|05 words]] - [[docs/lesson-16/06-files-and-steps|06 files and steps]] - [[docs/lesson-16/07-open-questions|07 open questions]]
- 17. [[docs/lesson-17/README|Round taa and end yaa]] (built 2026-09-30, the second rule page) - [[docs/lesson-17/02-build-record|build record]]
  - the notes: [[docs/lesson-17/01-design|01 design]]
- 18. [[docs/lesson-18/README|Al- (moon and sun letters)]] (built 2026-09-30, the first Qur'an words) - [[docs/lesson-18/02-build-record|build record]]
  - the notes: [[docs/lesson-18/01-design|01 design]]
- 19. [[docs/lesson-19/README|Joining alif]] (built 2026-10-05, the first pairs of words) - [[docs/lesson-19/02-build-record|build record]]
  - the notes: [[docs/lesson-19/01-design|01 design]]
- 20. [[docs/lesson-20/README|Wavy line (madd)]] (built 2026-10-05, the first heard question) - [[docs/lesson-20/02-build-record|build record]]
  - the notes: [[docs/lesson-20/01-design|01 design]]
- 21. [[docs/lesson-21/README|Letters that are not read]] (built 2026-10-06, the first "tap the letter" question) - [[docs/lesson-21/02-build-record|build record]]
  - the notes: [[docs/lesson-21/01-design|01 design]]
- 22. [[docs/lesson-22/README|Stopping]] (built 2026-10-06, the first stop signs, and a word as it is said composed beside it) - [[docs/lesson-22/02-build-record|build record]]
  - the notes: [[docs/lesson-22/01-design|01 design]]
- 23. [[docs/lesson-23/README|Al-Fatiha]] (built 2026-10-06, the first verse page, read and never scored) - [[docs/lesson-23/02-build-record|build record]]
  - the notes: [[docs/lesson-23/01-design|01 design]]
- 24. [[docs/lesson-24/README|Noon with jazam, and tanween]] (planned)
- 25. [[docs/lesson-25/README|Meem with jazam]] (planned)
- 26. [[docs/lesson-26/README|The bounce (qalqalah)]] (planned)
- 27. [[docs/lesson-27/README|Heavy and light letters]] (planned)
- 28. [[docs/lesson-28/README|The opening letters]] (planned)
- 29. [[docs/lesson-29/README|The last surahs]] (planned)

## How to keep this graph true
When a lesson is built, in the same sitting: change its line above from *planned* to *built*, write a `NN-build-record` note in its folder that links back to its README, this map and [[QAIDA-BUILD]], and give each of its notes a `tags:` line and a `Part of` line of `[[links]]`. Lessons 16 to 23 are the model: [[docs/lesson-16/08-build-record|Lesson 16's build record]], [[docs/lesson-17/02-build-record|Lesson 17's]], [[docs/lesson-18/02-build-record|Lesson 18's]], [[docs/lesson-19/02-build-record|Lesson 19's]], [[docs/lesson-20/02-build-record|Lesson 20's]], [[docs/lesson-21/02-build-record|Lesson 21's]], [[docs/lesson-22/02-build-record|Lesson 22's]], [[docs/lesson-23/02-build-record|Lesson 23's]].

## Fixes
Fix notes live in `fixes/` as text files. To make a fix reusable, write it as a note that links to the lesson it touched, like `[[docs/lesson-15/README|Lesson 15]]`, and tag it `#fix`.
