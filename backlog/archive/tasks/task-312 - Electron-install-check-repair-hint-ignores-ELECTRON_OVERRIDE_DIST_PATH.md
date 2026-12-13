---
id: TASK-312
title: Electron install check repair hint ignores ELECTRON_OVERRIDE_DIST_PATH
status: To Do
assignee: []
created_date: '2026-12-10T17:23:39Z'
updated_date: '2026-12-13T17:36:09Z'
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

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:36:09Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
