---
id: TASK-281.41
title: >-
  Main: untagged 400 to 900 ms stalls during active use delay hovers and all
  input
status: In Progress
assignee: []
created_date: '2026-12-15T17:33:14Z'
updated_date: '2026-12-15T17:42:34Z'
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

Recording: ~/Library/Application Support/pi/lag-probe/2026-12-15T15-47-07-38112.jsonl (copy and native samples in /tmp/lag-281-39: rec.jsonl, report.md, renderer.sample.txt, main.sample.txt).

Numbers:
- 74 slow hovers (pointerover), median 460 ms (calm: 13, median 408 ms; busy: 61, median 480 ms). 37% (calm) and 25% (busy) of slow-hover time falls in main blocks while the renderer was not blocked; about 26% of all slow-hover time. For keydowns it is 3 to 5%.
- While the user was active (about 13 of the 83 minutes): 437 main blocks, 177 s blocked (about 22% of the time), 72 blocks over 500 ms, 141 s of it untagged. While the user was away with threads streaming: 110 blocks, 10 s, 2 over 500 ms.
- Tagged parts are small: gc:minor about 5% of slow-hover time, backlog IPC (list-backlog-repositories, watch-backlog, get-backlog-tasks, about 0.4 s each) about 6% together, orchestration.project 2%.
- 60 s native sample of main while the user typed: the main thread was busy about 31%. Of the busy time, about 38% is V8 ValueSerializer (structured clone of outgoing IPC messages) and about 26% ValueDeserializer (incoming messages). The probe does not tag either, because they run outside the handlers. Main blocks of about 900 ms came every about 6 s, in step with `update-composer-draft` replies.

Likely main part: serializing the full app state for IPC replies (see TASK-281.40). The deserialization share has no named source yet.

Scope: tag IPC reply serialization and incoming message deserialization in the lag probe so they show by channel; re-measure after TASK-281.40 lands; fix or file what still blocks main over 200 ms during active use.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The lag probe tags main-process time spent serializing IPC replies and deserializing incoming messages, by channel, checked by an automated test
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Durable copy: ~/Downloads/lag-results/task-281-39-real-use/ (rec.jsonl = frozen at 18:10, full-recording.jsonl = whole file incl. the sampled minute, report.md, renderer.sample.txt, main.sample.txt, scripts/ with the attribution scripts).

2026-12-15: started as a Spec task in the epic workflow, OpenSpec change `lag-probe-tag-ipc-serialization`. User decision (split): this task builds only the IPC encoding and decoding tags in main (criterion #1) and merges when it passes review. Former criteria #2 (real-use re-measure after TASK-281.40, under 20% untagged main time) and #3 (fix or file every remaining main source over 200 ms) moved to TASK-281.43, which uses the automated real-data workload (TASK-281.42), not a manual recording. Based on current jk, which includes commit 64d05be5 (child records dropped from IPC replies).
<!-- SECTION:NOTES:END -->
