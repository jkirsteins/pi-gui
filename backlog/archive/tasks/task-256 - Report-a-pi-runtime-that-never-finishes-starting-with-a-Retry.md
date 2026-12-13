---
id: TASK-256
title: Report a pi runtime that never finishes starting, with a Retry
status: To Do
assignee: []
created_date: '2026-12-08T22:08:32Z'
updated_date: '2026-12-13T17:21:04Z'
labels:
  - desktop
  - runtime
  - ux
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/49
priority: low
type: enhancement
ordinal: 265000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: after TASK-147, the pi-gui window opens at once and shows "Starting pi..." wherever a pi runtime process is not ready, and quit always works. But if a runtime process never finishes starting (never created, or never answers its first message), "Starting pi..." shows until the user quits, with no explanation and no way to try again. Left out of TASK-147 by the user's choice on 2026-12-08 to keep that change small; this was TASK-254's second criterion. Rare: in the hangs seen, the utility process was never created.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A runtime process (a thread family's or the workspace runtime) that does not become ready within a bounded time is shown as failed to start, instead of Starting pi... forever
- [ ] #2 The failed state offers Retry, which starts the runtime again and shows Starting pi... while it starts
- [ ] #3 A test that holds the runtime from starting checks the failed state with an injected clock and that Retry recovers it
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:21:04Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-247, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
