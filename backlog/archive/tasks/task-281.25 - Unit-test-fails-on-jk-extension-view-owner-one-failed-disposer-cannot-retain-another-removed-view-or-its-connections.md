---
id: TASK-281.25
title: >-
  Unit test fails on jk: extension-view-owner "one failed disposer cannot retain
  another removed view or its connections"
status: To Do
assignee: []
created_date: '2026-12-12T16:04:04Z'
updated_date: '2026-12-29T21:55:22Z'
labels:
  - desktop
  - testing
dependencies: []
references:
  - apps/desktop/tests/unit/extension-view-owner.spec.ts
  - TASK-204.7
  - TASK-242
  - https://github.com/jkirsteins/pi-gui/pull/102
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 403000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-12 by the TASK-204.7 implementer (PR #102) after merging jk and running the full desktop unit suite: 837 passed, 1 failed.

The test "one failed disposer cannot retain another removed view or its connections" in apps/desktop/tests/unit/extension-view-owner.spec.ts fails on its own, and the same way on a fresh checkout of origin/jk. PR #102 does not touch that file. The test itself dates from PR #144 (commit 31f517af), so the failure comes from a later change on jk.

It is about releasing extension views and their connections when a disposer fails, which is close to TASK-242 (runtime view host keeps old extension view declarations), in flight in the same epic. Check whether a recent jk merge broke it, and coordinate with TASK-242.

Risk: a red unit test on jk breaks `pnpm test:desktop-unit` for every task.

To do: find the commit that broke it, fix the product or the test.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test passes on jk in repeated runs
- [ ] #2 The commit that broke it and the cause (product or test) are named in the task notes
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Lead to check first: TASK-242 (PR #108, merged into jk 2026-12-12) changed packages/pi-sdk-driver/src/process/runtime-view-host.ts (commits e4a62e62, 3287a8ee) to release view declarations on unregister, reload and invalidation. It did not touch extension-view-owner.spec.ts, but it is the most recent change near this code. Run the test at a32a9b9a^1 and a32a9b9a to see whether that merge broke it.

2026-12-29: epic TASK-281 was closed. This is a test-reliability bug, not a performance task, so it stays open on its own. The backlog tools cannot change its parent, so it is still listed under TASK-281.

2026-12-29: closed as won't do, by the user's decision, after epic TASK-281 was closed.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:43:24Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---

created: 2026-12-16T09:13:19Z

---

Seen again 2026-12-16 by the implementer of PR #161 (validate-mermaid-diagrams, branch pi/bug-with-mermaid-r-d59dbc): `pnpm test:desktop-unit` gave 927 passed, 1 failed, this test. It also fails when run alone. PR #161 does not touch this file or extension views. Not yet checked on a clean jk. Restored from the archive at the user's request; TASK-364 (desktop test suites pass reliably on jk) also lists this test.

---
<!-- COMMENTS:END -->
