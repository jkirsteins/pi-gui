---
id: TASK-478
title: >-
  Make the noticeDue access notes in keep-worker-notice-on-slow-start design
  complete and consistent
status: To Do
assignee: []
created_date: '2026-12-24T22:08:07Z'
labels:
  - orchestration
  - docs
dependencies: []
priority: low
type: docs
ordinal: 656000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the final review of PR #240 (OpenSpec change `keep-worker-notice-on-slow-start`, slow worker start keeps the lead's wake-up). A NOTE, not blocking: the design.md section `Review fix round 4` has a table of every place that reads or writes a child's `noticeDue` marker. It omits the implicit per-session projection and write (`projectOrchestrationChildrenForSessions` / `AppStore.refreshOrchestrationForSessions`), although it lists the equivalent full-list projection. Its blanket rule that every later change goes through `updateNoticeIf` also contradicts the table's own exceptions: the direct synchronous claim in `deliverChildNotice` and the drop in `dropChildNotice`. The reviewer found no unsafe write. Only the documentation is incomplete. Fix: add the per-session projection row and reword the blanket rule to name its exceptions. After the change is archived, apply this to the archived design or to the code comments, whichever is the living record.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The access notes list the per-session projection path
- [ ] #2 The general rule names the direct claim and drop exceptions
<!-- AC:END -->
