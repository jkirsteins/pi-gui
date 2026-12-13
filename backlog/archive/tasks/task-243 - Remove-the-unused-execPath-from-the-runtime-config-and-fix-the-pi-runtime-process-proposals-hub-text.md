---
id: TASK-243
title: >-
  Remove the unused execPath from the runtime config and fix the
  pi-runtime-process proposal's hub text
status: To Do
assignee: []
created_date: '2026-12-08T12:42:20Z'
updated_date: '2026-12-13T17:34:37Z'
labels:
  - desktop
  - runtime
  - docs
dependencies: []
references:
  - apps/desktop/electron/runtime/runtime-config.ts
  - packages/pi-sdk-driver/src/mcp-cli.ts
  - https://github.com/jkirsteins/pi-gui/pull/49
priority: low
type: chore
ordinal: 250000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: two review notes on TASK-147 (PR #49).
- `apps/desktop/electron/runtime/runtime-config.ts` (around line 15) sends `execPath` in the static runtime config, but nothing reads it: `mcp-cli.ts` uses the utility process's own `process.execPath`. Either wire it or remove the dead field, and fix the design text that claims main passes its own execPath.
- The `pi-runtime-process` proposal (around line 53, archived with the change once PR #49 merges) still says the MCP hub address and token go into the static runtime config. The code and design section 14 instead get the full address from the `mcpHub.server` reply and keep it out of `PI_GUI_RUNTIME_CONFIG`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The runtime static config carries no field that nothing reads, or execPath is actually used where the design says
- [ ] #2 No pi-gui doc or OpenSpec text says the MCP hub address or token travels in the static runtime config
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:34:37Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
