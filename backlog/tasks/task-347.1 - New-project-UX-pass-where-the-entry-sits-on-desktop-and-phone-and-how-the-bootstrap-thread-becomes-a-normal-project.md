---
id: TASK-347.1
title: >-
  New project UX pass: where the entry sits on desktop and phone, and how the
  bootstrap thread becomes a normal project
status: Done
assignee: []
created_date: '2026-12-23T19:55:04Z'
updated_date: '2026-12-23T21:31:05Z'
labels:
  - desktop
  - ios
  - ux
  - projects
dependencies: []
documentation:
  - >-
    backlog/docs/doc-3 -
    New-project-UX-entry-points-bootstrap-thread-and-form-TASK-347.1.md
parent_task_id: TASK-347
priority: high
type: feature
ordinal: 613000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Part of TASK-347 (read its description, acceptance criteria and notes first). The user wants to start a brand new project from pi-gui, on the desktop and on the paired phone: pi-gui makes the folder, runs git init, registers it as a project (so it shows on desktop and phone), and starts an agent thread there that bootstraps the repo with best-practice guardrails after interviewing the user. Prefer simple solutions for the common cases.

Why first: TASK-347 asks for an agreed UX before building. Placement decides the shape of every later slice, and the phone must offer the same flow without diverging from the desktop.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The desktop placement of New project is decided and agreed with the user: near New thread and visibly less prominent
- [x] #2 The phone placement of New project is decided and agreed with the user, consistent with the phone's existing New thread screen
- [x] #3 It is decided where the bootstrap thread lives before the repo exists, and how the new folder shows up as a normal project in the desktop sidebar and in the phone's project list
- [x] #4 The form fields are decided: location (remembered default base folder), name, description, and how the phone picks a location on the desktop's disk
- [x] #5 The agreed outcome is recorded in a backlog document linked from TASK-347, with mockups or screenshots
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Plan task. UX decisions agreed in the epic workflow thread on 2026-12-23: desktop quiet row + picker entry; phone row in New thread sheet; create folder + git init first, normal local thread; form with remembered base folder, phone picks from suggested base folders only.
Recorded in backlog doc-3 (backlog/docs/doc-3 - New-project-UX-entry-points-bootstrap-thread-and-form-TASK-347.1.md) with 7 mockups in backlog/docs/assets/doc-3/.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #232: https://github.com/jkirsteins/pi-gui/pull/232
<!-- SECTION:FINAL_SUMMARY:END -->
