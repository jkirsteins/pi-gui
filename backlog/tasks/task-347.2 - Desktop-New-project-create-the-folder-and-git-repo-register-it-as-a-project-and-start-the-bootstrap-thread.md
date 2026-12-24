---
id: TASK-347.2
title: >-
  Desktop New project: create the folder and git repo, register it as a project
  and start the bootstrap thread
status: Done
assignee: []
created_date: '2026-12-23T19:55:18Z'
updated_date: '2026-12-24T17:19:04Z'
labels:
  - desktop
  - projects
dependencies:
  - TASK-347.1
parent_task_id: TASK-347
priority: high
type: feature
ordinal: 614000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Part of TASK-347 (read its description, acceptance criteria and notes first). The user wants to start a brand new project from pi-gui, on the desktop and on the paired phone: pi-gui makes the folder, runs git init, registers it as a project (so it shows on desktop and phone), and starts an agent thread there that bootstraps the repo with best-practice guardrails after interviewing the user. Prefer simple solutions for the common cases.

Why: this is the desktop half of TASK-347 and the shared base the phone slice calls into. Follow the UX recorded by TASK-347.1.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A New project entry point exists on the desktop where the UX pass placed it, visibly less prominent than New thread
- [ ] #2 The form asks for the location (prefilled with the remembered default base folder), the project name and a description or prompt
- [ ] #3 The chosen base folder is remembered and prefilled next time
- [ ] #4 A target folder that already exists and is not empty is refused with a clear message, and nothing in it is changed
- [ ] #5 Starting creates the folder, runs git init, adds it as a project, and starts an agent thread inside the new repository with the description as its first message
- [ ] #6 The new project appears in the desktop project list right away and is visible to a paired phone like any other project
- [ ] #7 End-to-end tests cover the entry point, the remembered base folder, the non-empty folder refusal, and that the thread starts inside the new git repository
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Follow the agreed UX in backlog doc-3 (New project UX: entry points, bootstrap thread and form).

2026-12-24: Started as a normal Spec task thread (the epic workflow lead failed with ENOSPC). OpenSpec change: desktop-new-project.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #239: https://github.com/jkirsteins/pi-gui/pull/239
<!-- SECTION:FINAL_SUMMARY:END -->
