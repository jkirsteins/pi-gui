## Why

Finished sub threads pile up in the sidebar. An epic subtask lead that ends Closed stays, with its workers. A helper (a child started for research or a second opinion) stays after it has reported. Today the epic lead can only tell the user to archive them by hand, because its archive tool reaches only its own direct children. This change covers backlog tasks TASK-437.4 and TASK-437.1.

## What Changes

- The epic workflow runner archives a subtask lead, with every thread under it, once the lead's task is done and the lead is idle, whatever the outcome: merged, completed or closed. Today it skips closed leads.
- A closed subtask stays "Failed" on the workflow board. The workflow thread still gets the "ended without a merge" message before the lead is archived, and `update_epic_plan` can still count the subtask as done. The archive does not change the subtask's status.
- A helper is a child thread whose `create_child_thread` prompt has no `Role:` header. The app archives a helper, with every thread under it, when its run-ended notice (final report, failure or stop) lands in the parent's transcript, and the helper is idle. It does the same right after the parent stops a helper with `stop_child_thread`. This holds in every thread, not only in lifecycle tasks.
- Role workers (designer, implementer, reviewer, babysitter) are not archived by this rule. They keep today's behaviour.
- `archive_child_threads` accepts any thread under the caller: its children, their children, and the subtask leads of the epic workflow the caller runs, with the threads under those. Archiving a thread archives every unarchived thread under it first. A busy thread anywhere in that tree skips the whole call for that target. Threads outside the caller's tree are refused with "Only threads under this thread can be archived." The rule "only after the user explicitly asks" stays.
- **BREAKING** `archive_child_threads` no longer refuses a child that has its own unarchived children. It archives them with it.
- The instructions change: the workflow lead instructions say pi-gui archives the lead when its task ends with any outcome. A `create_child_thread` guideline says a child with no `Role:` header is archived once its report arrives, so more work goes to a new child thread. This reaches every thread, in a lifecycle task or not.

Not in this change: self-run (non-epic) tasks that end Closed (TASK-437.4 criterion #3); archiving role workers per phase (TASK-437.3); designer and reviewer archive at Merge (TASK-437.2). TASK-437.1 criterion #3 ("a child outside a lifecycle task is not archived") is replaced by the user's choice of 2026-12-26: helpers are archived in every thread.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: finished subtask leads of every outcome are archived with their workers; the workflow lead instructions say so.
- `child-thread-control`: the archive tool reaches the caller's whole tree and archives a thread with everything under it; helpers are archived once their report lands; a `create_child_thread` guideline says to start a new child for more work.

## Impact

- `apps/desktop/electron/workflows/app-store-workflows.ts` (`archiveFinishedLeads`).
- `apps/desktop/electron/orchestration/app-store-orchestration.ts` (`archiveChildThreadsToolResult`, `archiveIdleChild`, `stopChildThreadToolResult`, `handleChildSessionEvent`).
- `apps/desktop/electron/orchestration/orchestration-runtime.ts` (archive tool texts, one `create_child_thread` guideline).
- `apps/desktop/contracts/archive-family.ts` (a new tree walk that replaces `workflowArchiveOrderOf`).
- `plugins/lifecycle/prompts/workflow-lead.md`.
- Tests: `apps/desktop/tests/core/epic-workflow.spec.ts`, `apps/desktop/tests/core/thread-hierarchy-archive.spec.ts`, `apps/desktop/tests/unit/archive-child-threads.spec.ts`, new `apps/desktop/tests/unit/helper-auto-archive.spec.ts`.
