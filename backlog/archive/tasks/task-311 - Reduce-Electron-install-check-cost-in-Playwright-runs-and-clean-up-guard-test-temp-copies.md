---
id: TASK-311
title: >-
  Reduce Electron install check cost in Playwright runs and clean up guard-test
  temp copies
status: To Do
assignee: []
created_date: '2026-12-10T17:23:39Z'
updated_date: '2026-12-13T17:36:03Z'
labels:
  - testing
  - performance
dependencies: []
references:
  - TASK-310
  - https://github.com/jkirsteins/pi-gui/pull/80
  - apps/desktop/tests/helpers/electron-app.ts
  - scripts/electron-install.test.mjs
priority: low
type: enhancement
ordinal: 331000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #80 (TASK-310). Measured on macOS: about 145 ms per checker process, about 345 ms for the standalone pnpm postinstall. The desktop test helper runs the check at discovery and again in every Playwright worker that loads electron-app.ts. Full guard runs also leave two copied Electron launchers in temp storage (about 192 MB each on Linux). Options: run the check once in Playwright globalSetup or cache the result per process tree via an env var; delete the temp fixture copies after the guard tests.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:36:03Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
