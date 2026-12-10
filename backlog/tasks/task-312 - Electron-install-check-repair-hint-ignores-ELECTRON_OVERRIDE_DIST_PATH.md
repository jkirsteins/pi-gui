---
id: TASK-312
title: Electron install check repair hint ignores ELECTRON_OVERRIDE_DIST_PATH
status: To Do
assignee: []
created_date: '2026-12-10T17:23:39Z'
labels:
  - tooling
dependencies: []
references:
  - TASK-310
  - https://github.com/jkirsteins/pi-gui/pull/80
  - scripts/check-electron-install.mjs
priority: low
type: bug
ordinal: 332000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #80 (TASK-310). When ELECTRON_OVERRIDE_DIST_PATH points at a bad folder, the check fails (reproduced with an empty override: ENOENT), but the repair line tells the user to delete and reinstall the normal node_modules/electron/dist, which does not help while the override stays set. The message should name the override and say to fix or unset it.
<!-- SECTION:DESCRIPTION:END -->
