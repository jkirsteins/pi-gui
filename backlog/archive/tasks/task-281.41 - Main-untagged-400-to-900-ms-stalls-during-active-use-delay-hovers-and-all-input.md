---
id: TASK-281.41
title: >-
  Main: untagged 400 to 900 ms stalls during active use delay hovers and all
  input
status: In Progress
assignee: []
created_date: '2026-12-15T17:33:14Z'
updated_date: '2026-12-29T21:40:33Z'
labels:
  - desktop
  - performance
  - main
dependencies:
  - TASK-281.40
references:
  - TASK-281.39
  - TASK-278
  - TASK-281.40
  - apps/desktop/electron/diagnostics/lag-probe-core.ts
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 483000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: measured by TASK-281.39 on 2026-12-15 in real use (83 min, several threads open and streaming). Electron main is the browser process. It receives every mouse and key event from macOS and forwards it to the renderer, so a main stall delays hovers and key presses even when the renderer is free.

Recording: ~/Library/Application Support/pi/lag-probe/2026-12-15T15-47-07-38112.jsonl (durable copy in ~/Downloads/lag-results/task-281-39-real-use/).

Numbers from TASK-281.39:
- 74 slow hovers, median 460 ms. About 26% of slow-hover time falls in main blocks while the renderer was not blocked; for keydowns 3 to 5%.
- While the user was active (about 13 of 83 minutes): 437 main blocks, 177 s blocked, 72 blocks over 500 ms, 141 s of it untagged.
- 60 s native sample of main while the user typed: main busy about 31%. Main blocks of about 900 ms every about 6 s, in step with update-composer-draft replies.

Spike findings (2026-12-15, designer, Electron 37.10.3, matched against the real-use native sample):
- About 45% of main's busy time is our own structuredClone of the full app state in copyStateSharingChildren (apps/desktop/electron/application/app-store-utils.ts). About 20 async store methods return that copy (for example updateComposerDraft), after an await, so no ipc:<channel> section covers it. The "26% ValueDeserializer" in TASK-281.39 is the decode half of this clone, not incoming IPC.
- About 18% is invoke reply encoding (Electron sendReply after the handler's promise resolves). It can be timed directly.
- Decoding of incoming messages is done by Electron in native code with no JS hook. It measured about 0% of main's busy time in real use (0.04% from runtime processes, 0% from the renderer). User decision: not tagged; the evidence is recorded in the design.

Scope (user decisions 2026-12-15): tag invoke reply encoding by channel, and tag the full app state copy as state.copy (tag only; how and when the state is copied does not change). No decode tags. No re-measure or fixes here: they moved to TASK-281.43, which uses the automated real-data workload (TASK-281.42). TASK-281.40 removes full-state replies in parallel: merge jk before the PR stage and keep the tags working when the callers change.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The lag probe tags main-process time spent encoding IPC invoke replies, by channel, checked by an automated test
- [ ] #2 The lag probe tags main-process time spent copying the full app state (copyStateSharingChildren) as state.copy, checked by an automated test
- [ ] #3 The design records the spike evidence that incoming message decoding has no JS hook and measured about 0% of main's busy time in real use, so it is not tagged
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Durable copy: ~/Downloads/lag-results/task-281-39-real-use/ (rec.jsonl = frozen at 18:10, full-recording.jsonl = whole file incl. the sampled minute, report.md, renderer.sample.txt, main.sample.txt, scripts/ with the attribution scripts).

2026-12-15: started as a Spec task in the epic workflow, OpenSpec change `lag-probe-tag-ipc-serialization`. User decision (split): this task builds only the IPC encoding and decoding tags in main (criterion #1) and merges when it passes review. Former criteria #2 (real-use re-measure after TASK-281.40, under 20% untagged main time) and #3 (fix or file every remaining main source over 200 ms) moved to TASK-281.43, which uses the automated real-data workload (TASK-281.42), not a manual recording. Based on current jk, which includes commit 64d05be5 (child records dropped from IPC replies).

2026-12-15: user decisions after the designer's spike: drop decode tags (no JS hook, about 0% of real-use main time); add the state.copy tag around copyStateSharingChildren (about 45% of busy main time), tag only. Criteria #2 and #3 of the original task live in TASK-281.43.

2026-12-15: TASK-281.40 ends as completed with no code change. Its measurement on current jk (with 64d05be5, copy of the user's data, 1.8 MB state) found about 4 ms per full-state reply for the clone and about 2 ms for the encode. The 45% / 18% shares above come from the TASK-281.39 sample, recorded before 64d05be5. The tags stay in scope so TASK-281.43 can see these costs.

2026-12-29: the user closed epic TASK-281 now, on the Dec 15 numbers: on a copy of their data, jk had 0 slow composer keydowns out of 150 and 2 slow hovers out of 72 (before commit 64d05be5 the median slow keydown was 2.6 s). This work is no longer wanted. PR #157 closed without merging. Its lead could not run (its thread still failed on the Claude weekly quota), so the workflow thread closed it.
<!-- SECTION:NOTES:END -->
