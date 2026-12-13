---
id: TASK-326
title: >-
  Write lifecycle task state atomically so a failed write cannot corrupt
  state.json
status: To Do
assignee: []
created_date: '2026-12-11T12:24:09Z'
updated_date: '2026-12-13T17:15:29Z'
labels:
  - lifecycle
dependencies:
  - TASK-297
references:
  - plugins/lifecycle/src/state.ts
  - plugins/lifecycle/extensions/lifecycle.ts
priority: medium
type: bug
ordinal: 348000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Open BLOCKING review finding from TASK-297 (PR #74, change `rework-approval-delta`). The user accepted the PR with it open and asked for it to be filed.

`writeState` (plugins/lifecycle/src/state.ts) writes `.pi/task/state.json` in place. If a write fails partway (for example a short write followed by ENOSPC), the file is left as invalid JSON, `readState` returns undefined, and the task loses its stage and rework reason. In PR #74, `setStage` (plugins/lifecycle/extensions/lifecycle.ts around line 1280) catches a failed `writeState` on approval, calls `restoreApprovedCopy()` to put the old approved copy back, and replies "Stage stays design", which is then false. The reviewer reproduced it with an injected short write followed by ENOSPC: the approved copy was restored but state.json was truncated.

Fix: write the state to a temp file next to state.json and rename it into place, so a failure leaves the previous state whole. This helper is shared by every lifecycle task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A write of the task state that fails partway leaves the previous state.json valid and unchanged
- [ ] #2 After a failed state write on approval, the task keeps its stage and rework reason and the reply is true
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:15:29Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-237, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
