---
id: TASK-287
title: >-
  Project actions: verify script runs on Windows (tree kill, environment,
  cross-spawn)
status: To Do
assignee: []
created_date: '2026-12-09T20:59:49Z'
labels:
  - desktop
  - actions
  - windows
dependencies:
  - TASK-283
references:
  - TASK-283
  - openspec/changes/project-actions/design.md
  - .agents/skills/testing-windows-desktop/SKILL.md
priority: low
type: task
ordinal: 296000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
TASK-283 (project actions) ships a Windows path for script runs with no automated check, agreed by the user on 2026-12-09: Stop uses `taskkill /T`, then `taskkill /F` after 5 s; commands start through cross-spawn; the login-shell environment read is skipped on Windows. Core desktop tests run only on macOS and Linux, and Windows CI only packages. Verify it end to end on a Windows machine with the testing-windows-desktop skill, and fix what fails.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On Windows, a discovered package.json script starts from the project Run menu and streams its output in the run view
- [ ] #2 On Windows, Stop ends the script and its child processes, and the run shows as stopped
<!-- AC:END -->
