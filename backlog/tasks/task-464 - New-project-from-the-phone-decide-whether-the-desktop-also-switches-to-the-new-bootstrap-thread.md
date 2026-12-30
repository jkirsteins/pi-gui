---
id: TASK-464
title: >-
  New project from the phone: decide whether the desktop also switches to the
  new bootstrap thread
status: To Do
assignee: []
created_date: '2026-12-23T20:49:54Z'
labels:
  - desktop
  - ios
  - ux
  - projects
dependencies: []
priority: low
type: task
ordinal: 617000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #232 (TASK-347.1, New project UX pass, backlog doc-3). Doc-3 decision 3 says the desktop opens the bootstrap thread, and that the phone opens it when the phone started the flow. It leaves unclear whether a phone-started New project also changes the desktop's active thread, which could interrupt someone working at the desktop.

Decide this before or during the phone slice, and record it in doc-3. Simple default to consider: a phone start opens the thread only on the phone, and the new project and thread simply appear in the desktop sidebar.

Related tasks: TASK-347.4 (phone New project), TASK-347.2 (desktop New project), TASK-347.1 (UX pass).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 It is decided whether a phone-started New project changes the desktop's active thread, and doc-3 records the decision
<!-- AC:END -->
