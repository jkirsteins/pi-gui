---
id: TASK-207
title: Test that the startup schedule sweep runs before the scheduler timer is armed
status: To Do
assignee: []
created_date: '2026-12-07T11:33:00Z'
updated_date: '2026-12-13T17:33:13Z'
labels:
  - scheduled-tasks
dependencies: []
priority: low
type: chore
ordinal: 213000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #44 (TASK-203, change delete-schedules-of-archived-threads). Startup awaits the sweep of archived threads' schedules before arming the scheduled-task timer, which is correct today. The restart test only checks the final state and the file on disk, so it does not catch a regression where a due task fires before the sweep runs. Add a check that proves the ordering, for example a schedule that is already due and targets an archived thread, which must never be delivered at startup.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:33:13Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
