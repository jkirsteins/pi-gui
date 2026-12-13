---
id: TASK-83
title: Make the "output streams" shell test wait on a gate, not wall-clock time
status: To Do
assignee: []
created_date: '2026-12-06T13:19:06Z'
updated_date: '2026-12-13T17:17:02Z'
labels:
  - tests
  - shell-commands
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/8
  - apps/desktop/tests/core/composer-shell-commands.spec.ts
priority: low
type: chore
ordinal: 82000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #8 (OpenSpec change composer-shell-commands). The Electron test "output streams while the command runs" in apps/desktop/tests/core/composer-shell-commands.spec.ts sends `!echo first-line; sleep 5; echo second-line` and needs `first-line` to show within about 4 s while the command still runs. That depends on wall-clock time, which apps/desktop/tests/AGENTS.md warns against. The fix is a command that waits on a gate file the test creates after it has seen `first-line` (for example `echo first-line; while [ ! -f gate ]; do sleep 0.1; done; echo second-line`). The scenario in the spec names the exact command, so the spec scenario has to be reworded first.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The streaming scenario's command waits on a file the test creates, not on a fixed sleep
- [ ] #2 The test asserts first-line is shown and second-line is not before it creates the gate file, then that second-line appears after
- [ ] #3 The test passes with --repeat-each=5 under the core lane's normal worker count
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:17:02Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-240, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
