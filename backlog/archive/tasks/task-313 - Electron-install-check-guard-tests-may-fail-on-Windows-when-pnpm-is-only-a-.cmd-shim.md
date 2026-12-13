---
id: TASK-313
title: >-
  Electron install check guard tests may fail on Windows when pnpm is only a
  .cmd shim
status: To Do
assignee: []
created_date: '2026-12-10T17:23:39Z'
updated_date: '2026-12-13T17:19:23Z'
labels:
  - tooling
  - testing
  - windows
dependencies: []
references:
  - TASK-310
  - https://github.com/jkirsteins/pi-gui/pull/80
  - scripts/electron-install.test.mjs
priority: low
type: bug
ordinal: 333000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #80 (TASK-310). scripts/electron-install.test.mjs calls spawnSync("pnpm", ...) twice. On Windows, where pnpm is often only a pnpm.cmd shim, spawnSync without a shell cannot run it, so a local `pnpm check` / `test:guards` could fail. Reasoned from Node's Windows spawn rules, not run; GitHub Actions does not run on the fork, so Windows is unverified. Fix: spawn with shell on win32, or run pnpm's Node CLI entrypoint (process.env.npm_execpath).
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:19:23Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-179, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
