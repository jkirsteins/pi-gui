---
id: TASK-314
title: >-
  Root Electron install check makes Electron system libraries an install
  prerequisite on Linux
status: To Do
assignee: []
created_date: '2026-12-10T17:23:39Z'
updated_date: '2026-12-13T17:15:53Z'
labels:
  - tooling
  - ci
  - linux
dependencies: []
references:
  - TASK-310
  - https://github.com/jkirsteins/pi-gui/pull/80
  - scripts/check-electron-install.mjs
priority: low
type: task
ordinal: 334000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #80 (TASK-310). The root postinstall now starts the Electron binary, so `pnpm install` fails on a Linux machine that lacks Electron's runtime libraries (measured in design on bare node:22-bookworm: missing libnspr4.so). That includes jobs that never launch Electron, such as the website build and release metadata jobs. ubuntu-latest has the libraries today, but there is no CI run on the fork to confirm. Consider skipping the binary probe (keeping the file checks) where Electron is not needed, for example via an env flag in those jobs, or confirm the hosted runners keep passing.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:15:53Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-35, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
