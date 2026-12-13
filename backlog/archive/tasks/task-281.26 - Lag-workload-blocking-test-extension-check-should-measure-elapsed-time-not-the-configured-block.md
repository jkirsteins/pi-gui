---
id: TASK-281.26
title: >-
  Lag workload: blocking test extension check should measure elapsed time, not
  the configured block
status: To Do
assignee: []
created_date: '2026-12-12T19:13:19Z'
updated_date: '2026-12-13T17:38:40Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/scripts/lag-probe/extensions/block-on-new-thread.ts
  - apps/desktop/scripts/lag-probe/workload-cli.test.mjs
parent_task_id: TASK-281
priority: low
type: enhancement
ordinal: 404000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #111 (TASK-252, change `lag-workload-extensions`). The smoke check for the shipped test extension `apps/desktop/scripts/lag-probe/extensions/block-on-new-thread.ts` reads `blockedMs` from the extension's marker lines in `run-N/block-on-new-thread.log`. That value is the configured `PI_GUI_BLOCK_EXTENSION_MS`, not the measured time. If someone removed only the busy-wait loop, the marker would stay the same and the check in `apps/desktop/scripts/lag-probe/workload-cli.test.mjs` would still pass. Then it no longer proves that the extension creates the intended load.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The marker records the measured block time, and the smoke check fails when the busy-wait is removed
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:38:40Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
