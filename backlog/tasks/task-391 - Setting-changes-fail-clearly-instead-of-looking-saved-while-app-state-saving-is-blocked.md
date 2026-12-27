---
id: TASK-391
title: >-
  Setting changes fail clearly instead of looking saved while app-state saving
  is blocked
status: Done
assignee: []
created_date: '2026-12-15T09:27:31Z'
updated_date: '2026-12-26T07:26:06Z'
labels:
  - desktop
  - persistence
  - settings
dependencies: []
parent_task_id: TASK-473
priority: low
type: bug
ordinal: 472000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
When the desktop's app-state persistence is in its "blocked" state, `flushNow()` returns without error and writes nothing. A startup persistence error, for example a corrupt attachment file, causes that state. A setting change then looks saved in the UI but is lost on restart.

Known case: `setBundledMcpServerEnabled`, the bundled MCP server toggle in Settings. Turning a bundled MCP server off while saving is blocked shows it as off, but it comes back on after a restart.

Found by the TASK-360.4 designer (desktop remote bridge, epic TASK-360) during review, 2026-12-15. TASK-360.4 fixed this only for its own phone access switch: the switch refuses to change while settings cannot be saved. The user agreed to file the rest here. The likely fix is in the shared persistence or setter path, so that every setting change fails clearly while saving is blocked, rather than patching each setter.

Related tasks: TASK-360.4
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 While app-state saving is blocked, turning a bundled MCP server on or off is refused with a visible error, and the toggle keeps showing the saved value
- [ ] #2 Every other settings setter that persists through app state behaves the same way while saving is blocked, through one shared check rather than per-setter copies
- [ ] #3 A test puts persistence into the blocked state and proves a setting change is refused and is not lost or silently reverted after restart
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: refuse-settings-while-save-blocked
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #255: https://github.com/jkirsteins/pi-gui/pull/255
<!-- SECTION:FINAL_SUMMARY:END -->
