---
id: TASK-347.4
title: >-
  Phone New project: start a new project from the iOS app and open its bootstrap
  thread
status: Done
assignee: []
created_date: '2026-12-23T19:55:44Z'
updated_date: '2026-12-24T23:01:48Z'
labels:
  - remote
  - ios
  - desktop
  - projects
dependencies:
  - TASK-347.1
  - TASK-347.2
parent_task_id: TASK-347
priority: high
type: feature
ordinal: 616000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Part of TASK-347 (read its description, acceptance criteria and notes first). The user wants to start a brand new project from pi-gui, on the desktop and on the paired phone: pi-gui makes the folder, runs git init, registers it as a project (so it shows on desktop and phone), and starts an agent thread there that bootstraps the repo with best-practice guardrails after interviewing the user. Prefer simple solutions for the common cases.

Why: the user wants to begin new work away from the desk, not only new threads in existing projects (TASK-360.11, Done, already starts threads from the phone). This slice reuses the desktop creation flow from TASK-347.2 through the remote API, so the phone and desktop never diverge. Follow the phone UX recorded by TASK-347.1. The TASK-360 epic's test rule applies: focused desktop unit tests and cargo tests only, no Electron end-to-end or iOS simulator UI tests; iOS visuals are checked by the user on TestFlight.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 From the phone the user opens New project where the UX pass placed it, sees the remembered base folder prefilled, and enters a name and a description
- [ ] #2 The desktop creates the project exactly as with the desktop New project flow, and the new project appears in the phone's project list and the desktop sidebar
- [ ] #3 The phone opens the bootstrap thread once it has started, and the user can answer the agent's interview cards from the phone
- [ ] #4 A refused start (for example a non-empty folder) shows the desktop's error on the phone and creates nothing
- [ ] #5 Focused tests cover every criterion above: desktop unit tests for the remote command and cargo tests for the phone core
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Follow the agreed UX in backlog doc-3 (New project UX: entry points, bootstrap thread and form).

OpenSpec change: phone-new-project. Decided: the phone shows the non-empty-folder refusal after Create (no live check).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #245: https://github.com/jkirsteins/pi-gui/pull/245
<!-- SECTION:FINAL_SUMMARY:END -->
