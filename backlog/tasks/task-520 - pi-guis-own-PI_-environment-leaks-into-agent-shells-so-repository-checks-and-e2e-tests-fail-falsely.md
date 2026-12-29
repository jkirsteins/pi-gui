---
id: TASK-520
title: >-
  pi-gui's own PI_* environment leaks into agent shells, so repository checks
  and e2e tests fail falsely
status: To Do
assignee: []
created_date: '2026-12-27T21:07:56Z'
labels:
  - desktop
  - testing
  - agents
dependencies: []
priority: high
type: bug
ordinal: 730000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-473.12 implementer (PR #287, epic TASK-473). When an agent runs commands from a shell inside pi-gui, pi-gui's own environment variables leak in:
- PI_GUI_PROCESS_ROLE and PI_GUI_RUNTIME_CONFIG make `pnpm check` fail in packages/catalogs with "The catalog may only be written by Electron's main process". With both unset it passes.
- PI_MODEL and PI_PROVIDER make e2e test apps start on the agent's model instead of the test's seeded one.
Every agent that runs the repository's checks gets false failures, then wastes time or skips the check. Other implementers have reported the same (for example the "Desktop forgets an unpaired phone" task had to unset these to pass pnpm check).
Scope: agent shells and the test apps they start no longer inherit pi-gui's internal PI_GUI_* and model/provider variables (fix at the source: strip them when pi-gui spawns agent tool processes, and/or make the test harness and catalogs check ignore them). Not in scope: changing what these variables do inside pi-gui itself.
Related tasks: TASK-473.33 (composer send test seed), TASK-473.12.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm check passes when run from an agent shell inside pi-gui with no variables unset by hand
- [ ] #2 An e2e test started from an agent shell uses its own seeded model, not the agent's
<!-- AC:END -->
