## ADDED Requirements

### Requirement: A task's workers and helpers have no sidebar row

A task's lead is the top thread, through child links, of a thread in a worktree of an OpenSpec project; its workers and helpers are the threads under it. The sidebar SHALL draw no row for them, in any section, Pinned or Archived, and the lead's row SHALL have no expand control for them. A workflow's subtask leads stay nested under the workflow and each leads its own task. Child threads outside a task keep this capability's nesting rules.

#### Scenario: Only the lead's row shows

- **WHEN** the app with the built-in lifecycle has a git project with a committed `openspec/config.yaml`, the user starts a Worktree thread with the prompt "Ship it" and it replies, the lead starts child threads with the prompts "Role: implementer | Effort: low | Task: Ship it" and "Read the parser docs and report back.", each replies, the implementer is then pinned with `window.piApp.setSessionPinned(<implementer>, true)` and the test waits until its session in `window.piApp.getState()` has `pinnedAt` set, the helper is archived with `window.piApp.archiveSession`, and the Archived section is opened if its toggle is shown; the test checks first after `window.piApp.setThreadGrouping("workspace")` and again after `window.piApp.setThreadGrouping("time")`
- **THEN** in both groupings, of the lead, the implementer and the helper, only the lead has a `.session-row` in the sidebar, and it has exactly one
- **AND** in both groupings the sidebar has no `.pinned-thread-group .session-row` element (the Pinned section is absent or empty)
- **AND** in both groupings the lead's row has no button whose name starts with "Expand children of"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "only the lead's row shows"`

#### Scenario: A workflow's subtask lead nests under the workflow and has its own pills

- **WHEN** the sidebar model and `taskThreadsOf` get a state with a workflow thread W in a primary workspace, a workflow node whose lead L lives in a workspace with `kind: "worktree"` and `usesOpenSpec: true`, and one child link from L to an implementer I in L's workspace (link `role: "implementer"`)
- **THEN** L's entry has `parentKey` equal to W's key, and `flattenThreadTrees` over the model's folder rows, with W's and L's keys in the expanded set, lists W and L and not I
- **AND** `taskThreadsOf(state, L)` and `taskThreadsOf(state, I)` both return, in order, L with role "lead" and label "Lead", then I with role "implementer" and label "Implementer"
- **AND** `taskThreadsOf(state, W)` does not contain L or I
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a workflow's subtask lead nests under the workflow and has its own pills"`
