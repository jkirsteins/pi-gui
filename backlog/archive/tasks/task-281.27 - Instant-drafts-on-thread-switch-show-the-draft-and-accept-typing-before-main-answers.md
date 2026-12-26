---
id: TASK-281.27
title: >-
  Instant drafts on thread switch: show the draft and accept typing before main
  answers
status: To Do
assignee: []
created_date: '2026-12-12T20:41:32Z'
updated_date: '2026-12-26T03:46:15Z'
labels:
  - desktop
  - renderer
  - performance
  - ux
dependencies: []
references:
  - TASK-204.4
  - TASK-204.9
  - TASK-281.13
parent_task_id: TASK-473
priority: high
type: enhancement
ordinal: 405000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-12 by TASK-204.9's slow-main end-to-end test (PR #112), main slowed 2 s per IPC call.

Today (by TASK-204.4's approved design): a thread switch shows the header at once (about 3 ms), but the composer stays empty, busy and refuses typing until main answers the switch. Alpha's draft appears only about 2.9 s later. Text typed in that window is refused and lost. This guards against a draft landing in the wrong thread.

TASK-204.9 relaxed its walkthrough to wait for the switch before checking the draft and typing (user decision 2026-12-12), and this task was filed instead.

Goal: the window keeps each thread's latest draft locally, so a switch shows the target thread's draft at once and accepts typing immediately, while drafts still never land in the wrong thread and main still ends with the right draft per thread. This replaces part of TASK-204.4's behaviour and needs a fresh design. Draft sync has been fragile; reuse TASK-204.4's slow-main tests. When done, TASK-281.13 (selectSession waits for the composer) may become unnecessary, and TASK-204.9's walkthrough can check drafts before main answers.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With main slowed, switching back to a thread shows its draft in the composer before main answers the switch
- [ ] #2 Text typed right after a switch, before main answers, is kept and saved to that thread
- [ ] #3 A draft never lands in another thread, including under rapid switches and failed switches, checked by the existing TASK-204.4 scenarios
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-26T03:46:15Z

---

Duplicate of TASK-473.8: merged into it in the 2026-12-26 reshape of TASK-473 (desktop and phone share one client core).

---
<!-- COMMENTS:END -->
