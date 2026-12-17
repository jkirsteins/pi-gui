## ADDED Requirements

### Requirement: A task's workers and helpers have no sidebar row

A task's lead is the top thread, through child links, of a thread in a worktree of an OpenSpec project. Its workers and helpers are the threads under it. The sidebar SHALL draw no row for them: not in folder or time sections, not under the lead, not in Pinned and not in Archived. The lead's row SHALL have no expand control for them. Leads nested under a workflow thread, and child threads outside a task, keep the nesting rules of this capability.

#### Scenario: Only the lead's row shows

- **WHEN** the app with the built-in lifecycle has a git project with a committed `openspec/config.yaml`, the user starts a Worktree thread with the prompt "Ship it" and it replies, the lead starts child threads with the prompts "Role: implementer | Effort: low | Task: Ship it" and "Read the parser docs and report back.", each replies, the implementer is then pinned with `window.piApp.setSessionPinned(<implementer>, true)` and the test waits until its session in `window.piApp.getState()` has `pinnedAt` set, the helper is archived with `window.piApp.archiveSession`, and the Archived section is opened if its toggle is shown; the test checks once with workspace grouping and once more after `window.piApp.setThreadGrouping("time")`
- **THEN** in both groupings, of the lead, the implementer and the helper, only the lead has a `.session-row` in the sidebar, and it has exactly one
- **AND** in both groupings the sidebar has no `.pinned-thread-group .session-row` element (the Pinned section is absent or empty)
- **AND** in both groupings the lead's row has no button whose name starts with "Expand children of"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "only the lead's row shows"`
