---
id: TASK-473.40
title: >-
  Archiving a thread that has open started threads can show New thread for an
  unrelated project when its own project was removed
status: To Do
assignee: []
created_date: '2026-12-30T19:22:49Z'
labels:
  - desktop
  - bug
dependencies: []
parent_task_id: TASK-473
priority: low
type: bug
ordinal: 786000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found in the review of TASK-473.39 (epic TASK-473). When the user removed a project from pi-gui but one of its worktrees is still listed, and archives a thread in that worktree that has started threads that are still open (for example a lead with its workers), the after-archive rule points to the removed project and pi-gui then takes the first project in the list, so the New thread screen shows an unrelated project. Code: selection_after_family in crates/pi-client-core/src/thread_actions.rs. TASK-473.39 fixes the same fault in selection_after_archive for a thread archived alone; this is the older family rule. Seen in a unit test of the rule, not in the running app. Rare; no work is lost.
Scope: when the archived thread's project is no longer listed, the family rule picks the same target as TASK-473.39's fixed rule, with a test.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Archiving a thread with open started threads in a worktree of a removed project never shows New thread for an unrelated project, proven by a core test
<!-- AC:END -->
