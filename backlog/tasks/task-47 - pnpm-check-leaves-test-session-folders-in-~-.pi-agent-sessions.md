---
id: TASK-47
title: pnpm check leaves test session folders in ~/.pi/agent/sessions
status: To Do
assignee: []
created_date: '2026-12-05T19:20:13Z'
labels:
  - fork
milestone: m-1
dependencies: []
priority: low
ordinal: 47000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Seen during the build: every run of the fork's unit tests leaves about 20 folders named --private-var-folders-...-T-pi-... in the user's real pi sessions folder. The tests should use a temporary agent directory. This is upstream behaviour.
<!-- SECTION:DESCRIPTION:END -->
