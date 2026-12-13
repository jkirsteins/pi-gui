---
id: TASK-339
title: 'Base sync chip: prove a joined fetch waits for the running fetch'
status: To Do
assignee: []
created_date: '2026-12-11T20:19:55Z'
updated_date: '2026-12-13T17:37:34Z'
labels:
  - desktop
  - git
  - tests
dependencies: []
references:
  - apps/desktop/electron/platform/files/base-branch-sync.ts
  - apps/desktop/tests/core/base-sync-chip.spec.ts
  - https://github.com/jkirsteins/pi-gui/pull/94
priority: low
type: chore
ordinal: 371000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow-up from the final review pass on PR #94 (TASK-333, change base-branch-sync-chip). The user accepted this test gap to merge.

`fetchBase` in apps/desktop/electron/platform/files/base-branch-sync.ts joins a fetch that is already running for the same cwd+base (module Map of in-flight promises). The app behaviour is correct; the reviewer verified it shares success, a 401 error and a timeout with joined callers and clears the entry after each.

The gap: the Electron check for scenario "Reopening the popover during a fetch starts no second fetch" (apps/desktop/tests/core/base-sync-chip.spec.ts, around line 248) counts git processes only. Replacing the Map hit's `return current` with `return Promise.resolve()` (the second caller reports success at once without waiting) still passes it. The reviewer's probe /tmp/pi-pr94-r2.REYYHsSE/single-flight-probe.mjs passes on the real code and fails on that mutant.

Fix: add a unit test that holds a fetch, calls fetchBase twice, and asserts the second call stays pending until the first settles and then gets the same result (and the same error on failure). Chain it in front of the scenario's Electron check.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A unit test holds one fetch, calls fetchBase twice for the same project, and fails if the second call settles before the first
- [ ] #2 The test fails with `return Promise.resolve()` in place of the in-flight Map hit and passes on the real code
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:37:34Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
