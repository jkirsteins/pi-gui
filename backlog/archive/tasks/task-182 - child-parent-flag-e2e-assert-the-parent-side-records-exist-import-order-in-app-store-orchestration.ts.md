---
id: TASK-182
title: >-
  child-parent-flag e2e: assert the parent-side records exist; import order in
  app-store-orchestration.ts
status: To Do
assignee: []
created_date: '2026-12-06T22:52:28Z'
updated_date: '2026-12-13T17:31:46Z'
labels:
  - lifecycle
  - desktop
  - tests
dependencies: []
references:
  - apps/desktop/tests/core/child-parent-flag.spec.ts
  - apps/desktop/electron/orchestration/app-store-orchestration.ts
  - apps/desktop/tests/unit/child-parent-flag.spec.ts
priority: low
type: chore
ordinal: 180000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from PR #39 (change single-lead-per-task, TASK-171).

1. apps/desktop/tests/core/child-parent-flag.spec.ts: the parent-side assertions use `.every(...)` on a filtered list that can be empty, so they pass vacuously. After the restart the parent session is probably never reopened, so the post-restart "parent reads no value" check proves nothing. Assert that the filtered lists are non-empty. Reopen the parent after the restart if that check should stay.
2. apps/desktop/electron/orchestration/app-store-orchestration.ts:1: the new local import sits above the node: imports. The rest of the file puts node imports first.
3. The unit test "reopened sessions get the parent flag only when they are children and the lifecycle is on" tests the pure helper flagsForOpening, not the extensionFlagValuesForSession wiring in app-store.ts. The core restart test covers the wiring today. Optionally add a direct wiring test.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Second-pass review note (PR #39, fix b8a73cc8): the same-error early return in assignRole (plugins/lifecycle/extensions/lifecycle.ts:357) also applies to threads without the pi-gui-parent-session flag. That is harmless, but no test proves that a repeated block writes no new lifecycle-role entry. Add one.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:31:46Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
