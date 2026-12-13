---
id: TASK-176
title: >-
  Set PI_GUI_CLAUDE_EXECUTABLE once at startup and ignore inline paths when
  detecting bridge copies
status: To Do
assignee: []
created_date: '2026-12-06T22:48:25Z'
updated_date: '2026-12-13T17:31:33Z'
labels: []
dependencies:
  - TASK-158
references:
  - https://github.com/jkirsteins/pi-gui/pull/34
priority: low
type: chore
ordinal: 174000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #34 (bundle-claude-bridge, TASK-158). packages/pi-sdk-driver/src/bundled-claude-bridge.ts sets the process-wide `PI_GUI_CLAUDE_EXECUTABLE` on every resource load, not once in main as design D3 says. It follows whatever PATH holds at the last load, and every child process inherits it. Separately, `packageNameOf` reads `package.json` from the process's current directory for inline extension paths such as `<inline:name>`. So pi-gui started from inside a pi-claude-bridge checkout would drop the bundled bridge. It also reads files synchronously for every extension on every load.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 PI_GUI_CLAUDE_EXECUTABLE is set once at app startup after PATH is augmented, or design.md records why it is not
- [ ] #2 Inline and non-file extension paths are never treated as a pi-claude-bridge copy, covered by a test
- [ ] #3 Detecting bridge copies does not read package.json from the process's current directory
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:31:33Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
