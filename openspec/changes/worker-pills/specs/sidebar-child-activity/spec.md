## ADDED Requirements

### Requirement: A task lead's row rolls up its hidden workers and helpers

A task's workers and helpers have no sidebar row, but the lead's row SHALL roll up their questions, runs and turn-gate waits as if they were nested under it, by the priority in "Status marks follow a fixed priority". Archived workers and helpers SHALL NOT roll up.

#### Scenario: A task lead rolls up its hidden workers

- **WHEN** the sidebar model is built for an idle lead in a workspace with `kind: "worktree"` and `usesOpenSpec: true`, with two child links in the same workspace, an implementer (link `role: "implementer"`) and a helper (no `role`), in five cases: the implementer runs; the helper has an open question; the helper waits for a turn slot (`turnWait: "slot"`); the implementer runs and is archived; nothing runs, asks or waits
- **THEN** the lead's indicator is, in order: "running", "waiting", "slot", "none", "none"
- **AND** in every case, `flattenThreadTrees` over the model's folder rows, with the lead's key in the expanded set, lists only the lead
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a task lead rolls up its hidden workers"`
