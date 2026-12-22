---
id: TASK-360.48
title: >-
  Phone: a Workflow pill leads back from subtask leads, and subtask leads are
  read-only like the desktop
status: Done
assignee: []
created_date: '2026-12-21T11:50:39Z'
updated_date: '2026-12-22T03:43:38Z'
labels:
  - ios
  - remote
dependencies:
  - TASK-360.39
  - TASK-360.44
parent_task_id: TASK-360
priority: high
type: enhancement
ordinal: 591000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user found on 2026-12-21, while dogfooding:
1. **No way back:** on the phone, an epic workflow thread shows its subtask leads as pills (TASK-360.39, TASK-360.44). Tapping one opens that lead with its own worker pills, but nothing leads back to the workflow thread.
2. **Read-only:** subtask leads in a workflow should be read-only. The user talks to the workflow lead, which talks to the subtask leads.

The user chose (2026-12-21) to do the desktop and the phone together:
- The desktop part is **TASK-228.1**: "Workflow subtask leads and their workers are read-only, with a Chat with Workflow button". It runs in its own thread.
- This task is the phone part:
  - **Workflow pill:** every subtask lead, and each of its workers, shows a **Workflow** pill first in its pill row, which opens the workflow thread.
  - **Read-only:** subtask leads and their workers are read-only on the phone, with the same notice and a **Chat with Workflow** button that opens the workflow thread, mirroring TASK-228.1 exactly. Workflow threads and task leads outside a workflow stay writable. The phone offers no way to unlock.

Order: the Workflow pill can be built at once. The read-only half mirrors TASK-228.1, so build it from the data and rule that TASK-228.1 adds to the desktop, and merge after TASK-228.1 is merged into `jk`; the lead holds that order itself. TASK-228.2 (the main process refusing user messages to read-only threads on every path, including the remote API) stays in the backlog.

The pill row stays a single sideways-scrolling line, with the fade, scroll-into-view and edge needs-you dot (user decision, 2026-12-17).

Tests: focused cargo and desktop unit tests, plus at most one focused UI test per scenario on the reused simulator (`ios.mjs test --only ...`). Never the full UI or end-to-end suites.

Part of TASK-360 (read its "Confirmed decisions" before starting).

Related tasks: TASK-228.1, TASK-228.2, TASK-360.39, TASK-360.44
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 On the phone, every workflow subtask lead and each of its workers shows a Workflow pill first in its pill row, and tapping it opens the workflow thread
- [x] #2 On the phone, a workflow subtask lead and its workers show a read-only notice with a Chat with Workflow button that opens the workflow thread, matching TASK-228.1 on the desktop, and their composer cannot send
- [x] #3 Workflow threads and task leads outside a workflow keep a working composer on the phone, and the phone offers no way to unlock a read-only thread
- [x] #4 Focused cargo and desktop unit tests, plus at most one focused UI test per scenario on the reused simulator, cover every criterion above
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-21: Picked up as OpenSpec change phone-workflow-pill-read-only (Spec task).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PR #206 merged into jk. On the phone, workflow subtask leads and their workers/helpers show a Workflow pill first in the pill row (opens the workflow thread) and are read-only with the desktop's notice and a Chat with Workflow button (reusing TASK-228.1's readOnlyEntryOf in the desktop projection). Workflow threads and task leads outside a workflow stay writable; no unlock. Review fixes: pinned subtask leads keep their workflow pill; running subtask leads cannot steer, queue or stop.
<!-- SECTION:FINAL_SUMMARY:END -->
