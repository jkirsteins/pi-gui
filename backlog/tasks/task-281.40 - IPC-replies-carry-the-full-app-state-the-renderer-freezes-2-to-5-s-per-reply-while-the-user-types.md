---
id: TASK-281.40
title: >-
  IPC replies carry the full app state: the renderer freezes 2 to 5 s per reply
  while the user types
status: Done
assignee: []
created_date: '2026-12-15T17:33:05Z'
updated_date: '2026-12-15T18:13:48Z'
labels:
  - desktop
  - performance
  - renderer
dependencies: []
references:
  - TASK-281.39
  - TASK-281.5
  - TASK-275
  - apps/desktop/electron/preload.ts
  - apps/desktop/src/features/conversation/hooks/use-composer-draft-sync.ts
  - apps/desktop/electron/ipc/register-desktop-ipc.ts
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 482000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: measured by TASK-281.39 on 2026-12-15 in real use (branch build of current jk plus the hover probe, 83 min, several threads open and streaming). This is the main cause of the typing lag and a large part of the hover lag the user reports.

Recording: ~/Library/Application Support/pi/lag-probe/2026-12-15T15-47-07-38112.jsonl (copy and native samples in /tmp/lag-281-39: rec.jsonl, report.md, renderer.sample.txt, main.sample.txt).

Numbers:
- 142 slow keydowns in the composer, median 1.5 s (calm machine: 21, median 2.1 s; busy machine: 121, median 1.4 s). Handling takes 5 ms or less; the time is input delay.
- 91 to 92% of slow-keydown time falls inside renderer blocks of 1 s or more. 41% (calm) to 66% (busy) of slow-hover time too.
- 47 renderer blocks of 2.2 to 2.8 s (one 7.6 s), about 118 s in total, about 99% untagged (not render, not state push). Same size on a calm and a busy machine (median 2.3 s and 2.5 s), so machine load is not the cause.
- They only occur while the user acts. While threads streamed with the user away (minutes 11 to 82), no renderer block went over about 110 ms. Delta state pushes (TASK-275) are cheap.
- 60 s native sample while the user typed (271 slow keydowns, median 2.2 s): renderer blocks of 3.5 to 4.9 s every about 6 s, one per `update-composer-draft` call (5 per 30 s). On the renderer main thread, 59% of samples are in one microtask that runs a deep recursive native call setting object properties (Electron contextBridge copying a promise result into the page), and 7% in ValueDeserializer (decoding the IPC reply). JavaScript itself is about 4%. Renderer memory went from 1.8 GB to 3.6 GB during that minute.

Cause: `updateComposerDraft` (preload.ts) and 74 preload calls in total resolve to the full `DesktopAppState`. Main serializes it, the renderer deserializes it, and contextBridge deep-copies it into the page. The state includes `orchestrationChildren` (TASK-281.5 measured 507 children, about 30 MB, mostly evidence). use-composer-draft-sync.ts reads only `state.composerDraft` from the reply.

Fix direction (designer decides): IPC replies return only what the caller needs (for the draft write, an acknowledgement or the draft), and the renderer gets state through the delta pushes; or keep large data such as orchestration child evidence out of the state the renderer receives. Start with the calls made while typing and hovering.

Out of scope: main-process stalls that are not reply serialization (separate subtask).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Writing a composer draft while typing does not send the full app state to the renderer, checked by an automated test
- [ ] #2 No IPC reply made by typing, hovering, selecting a thread or switching views carries the full app state, checked by an automated test or a static check
- [ ] #3 A lag probe recording of typing in the composer with several threads open on the user's real data shows no renderer block over 500 ms while typing, with the numbers in the notes
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Durable copy: ~/Downloads/lag-results/task-281-39-real-use/ (rec.jsonl = frozen at 18:10, full-recording.jsonl = whole file incl. the sampled minute, report.md, renderer.sample.txt, main.sample.txt, scripts/ with the attribution scripts).

2026-12-15: started as a Spec task, OpenSpec change `ipc-replies-without-full-state`. User decision (via workflow): measure first, automatically, on current jk (has 64d05be5, child records already out of replies) with a read-only temp copy of the user's pi data; full scope only if a draft-write, selection or view-switch reply still causes a renderer block over 50 ms, else narrow or end as completed. AC #3 (user recording) replaced by automated checks; no check may need a user recording.

## Measurement on current jk (2026-12-15) and outcome
Setup: throwaway clone of jk at cc375c4e (includes 64d05be5), own Electron user data folder, PI_APP_TEST_MODE=background, PI_GUI_LAG_PROBE=1, no provider. Read-only copy of the user's pi data (231 workspaces, 861 threads, 74 MB child records, sessions); credential files left out; paths rewritten into /private/tmp/r40 (same length). User's running app untouched. 3 passes: typing through the real composer (10 bursts of 10 characters, 11 debounced draft writes per pass), then 8 sidebar thread clicks. Machine load 33 to 47 on 10 cores, other programs about 61% CPU.

| Reply | v8 size | Main: clone | Main: encode | Renderer long task at resolve | Round trip med/max |
| --- | --- | --- | --- | --- | --- |
| update-composer-draft (n 28) | 1.81 MB | 4.0 ms | 1.9 ms | none | 62 / 86 ms |
| select-session (n 20) | 1.80 MB | 3.9 ms | 1.6 ms | none | 67 / 85 ms |
| set-active-view (n 7) | 1.81 MB | 4.0 ms | 1.8 ms | none | 72 / 84 ms |
| select-workspace (n 6) | 1.81 MB | 4.1 ms | 1.7 ms | none | 5.3 s (empty non-git folders in the copy, not reply cost) |
| state-request / getState (n 20) | 1.81 MB | 4.0 ms | 2.0 ms | none | 23 / 26 ms (whole pipeline) |

- 33 draft writes while typing: 0 long tasks of 50 ms or more; no slow keydowns or clicks recorded. Longest renderer block in the run: 119 ms on a cross-workspace thread switch (render:app 42 ms), not reply cost.
- Cause: commit 64d05be5 (change fix-renderer-memory-growth, merged to jk 2026-12-15) already fixed it by dropping orchestrationChildren from replies and pushes and sharing runtime parts. TASK-281.39 measured a build without it (2.2 to 4.9 s blocks per draft write).
- AC #1 and #2 are not met as written: replies still carry the full state (1.8 MB), costing about 6 ms in main and about 20 ms in the renderer per reply, under the user's 50 ms rule. User decision: end as completed, do not build the draft-write fix. AC #3 (user recording) was replaced by the automated measurement above.
- Gaps: no credentials (real runtime parts may be bigger), no streaming threads, empty workspace folders (no git data). TASK-281.43 re-measures with those covered.
- Artifacts: ~/Downloads/lag-results/task-281-40-measure/ (spike-pass1-3.json, lag probe recordings and reports, r40-spike.spec.ts).

Temp data copy kept for TASK-281.42 (user decision 2026-12-15): /private/tmp/r40 (4.2 GB, chmod 700) holds copies of the user's thread transcripts, sessions, catalog and child records, without credential files. TASK-281.42 may reuse it read-only or work on its own copy of it, never change it in place.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed without a merge: Measured on current jk (cc375c4e, includes 64d05be5) with a read-only copy of the user's data: 231 workspaces, 861 threads, 3 passes, machine load 33 to 47 on 10 cores. Draft-write, select-session, set-active-view and getState replies are each about 1.8 MB (v8 size). Each costs about 4 ms clone plus 2 ms encode in main and causes no renderer block of 50 ms or more. getState's whole round trip is 23 ms median and 26 ms max. 33 draft writes while typing caused 0 long tasks and no slow keydowns. Commit 64d05be5 already fixed the cause by dropping child records from replies. AC #1 and #2 are not met as written, because replies still carry 1.8 MB of state, about 6 ms in main and about 20 ms in the renderer, under the user's 50 ms rule. Gaps: no credentials, no streaming, empty workspace folders. TASK-281.43 re-measures with those covered. User chose not to build the draft-write fix.
<!-- SECTION:FINAL_SUMMARY:END -->
