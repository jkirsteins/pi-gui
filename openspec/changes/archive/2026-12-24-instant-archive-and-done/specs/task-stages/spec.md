## ADDED Requirements

### Requirement: An archive option announces the coming archive at once

The plugin SHALL emit `pi-gui:archive-task-pending` with the session id at once when "Done and archive" is applied in `set_stage`, when "Merge and archive" is picked on the merge card, and when Done applies from a "Merge and archive" approval. Other options SHALL NOT emit it. This is in addition to `pi-gui:archive-task`, which still comes when the run that applied Done settles unstopped.

#### Scenario: Archive options emit the pending event and keep-open options do not

- **WHEN** the lifecycle extension is loaded with a fake `pi` whose event bus delivers emitted events to listeners, in a temporary git task worktree at stage monitor, with the session id "s" holding the lead role:
  - (a) a fake `gh` reports pull request #21 as MERGED, `set_stage` is called with `stage: "done"` and a summary, and the fake `select` answers "Done and archive"
  - (b) the same in a fresh worktree with the answer "Done, keep open"
  - (c) in a fresh worktree the merge card for ready PR #21 is answered "Merge and archive"; then the fake `gh` reports #21 as MERGED and `set_stage` is called with `stage: "done"` and a summary
  - (d) the same as (c) in a fresh worktree with the answer "Merge, keep open", and the Done card that `set_stage` then shows answered "Done, keep open"
- **THEN** in (a), `pi-gui:archive-task-pending` was emitted exactly once, with the data `{ sessionId: "s" }`, during `set_stage`
- **AND** in (c), it was emitted exactly twice, with that data: once after the merge card answer and before `set_stage`, and once during `set_stage`
- **AND** in (b) and (d), it was never emitted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "archive options emit the pending event and keep-open options do not"`
