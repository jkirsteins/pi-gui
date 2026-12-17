## Why

A lifecycle task keeps every thread it started in the sidebar until the whole task is archived at Done. Finished helpers (research, spikes, second opinions) and finished role workers pile up under the task and hide what is still active. Also, one implementer serves the whole task. Its context grows through build, the pull request and every review fix round, and gets compacted, so review fixes run on stale context.

Backlog: epic TASK-437 with subtasks TASK-437.1 (helpers), TASK-437.2 (designer and reviewer at Merge) and TASK-437.3 (fresh implementer per review fix round).

## What Changes

- pi-gui gets one new way for a plugin to archive a thread: a thread's plugin can ask pi-gui to archive one of that thread's direct children, either at once if it is idle, or as soon as it has reported to its parent.
- In a lifecycle task, a helper (a child started without a `Role:` brief) is archived by pi-gui as soon as its final report has reached its parent. This also holds when the helper failed or was stopped: the notice reaches the parent first, then the helper is archived.
- When a task enters Merge (stage `monitor`), pi-gui archives the designer and the reviewer. The implementer and the PR Babysitter stay until Done. The roles of the designer and the reviewer become free, so a later designer or reviewer can be started.
- In stage review, an implementer brief no longer is refused when the task has an implementer. Instead the plugin first has pi-gui archive the old implementer, then lets the new one start. If the old implementer is still working, the brief is refused. At most one implementer is unarchived at any time. In build and pr, the one-thread-per-role rule stays as it is.
- The lead's instructions say: start a new helper for follow-up work; each review fix round goes to a fresh implementer, with a written brief; the current implementer does the archive commit and `gh pr ready`; the designer and reviewer are archived at Merge.

Not changing: child threads outside lifecycle tasks; the rule that agents use `archive_child_threads` only when the user asks; archiving the whole task at Done; freshness of the designer and the reviewer per round.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-workers`: the one-thread-per-role rule gets a review fix round exception; new requirements for helper archive, Merge archive and fresh fix round implementers.
- `child-thread-control`: new requirement for a plugin request that archives a direct child.
- `role-instructions`: the lead's worker rules change for fix rounds, Merge and helpers.

## Impact

- `plugins/lifecycle/src/workers.ts`, `plugins/lifecycle/extensions/lifecycle.ts`, `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/always.md`.
- `apps/desktop/electron/orchestration/orchestration-runtime.ts`, `app-store-orchestration.ts`, `apps/desktop/electron/runtime/runtime-bridges.ts`, `apps/desktop/electron/main.ts`, `apps/desktop/contracts/desktop-state.ts` (one new optional field on the child record).
- Tests: `plugins/lifecycle/test/lifecycle-workers.test.ts`, `plugins/lifecycle/test/prompts.test.ts`, new `apps/desktop/tests/core/worker-auto-archive.spec.ts`, new `apps/desktop/tests/unit/archive-child-request.spec.ts`.
