## Why

When the user archives a thread from the UI, the row shows "Archiving..." and stays until main has stopped the run, closed the dialogs, archived every thread of the family, retired the worktree, deleted the scheduled tasks and rebuilt the state. When the user picks "Done and archive" on the Done card or "Merge and archive" on the merge card, the thread stays in the list with a spinner for the rest of the lead's run, and then the slow archive runs on top. The user asked: "can archiving or marking threads as done - when initiated via the ui by the user - be instantaneous?"

Restore is the undo of archive. It runs the same kind of slow action and shows "Restoring..." on the row until main answers. If archive became instant and its undo stayed slow, the two would feel inconsistent, and a user who archives by mistake would wait to get the thread back. The user's confirmed understanding covers both: "UI archive and restore: apply an optimistic patch at once".

## What Changes

- Archive from the sidebar, the header menu, the shortcut or the command palette hides the thread, and the threads archived with it, at once. The window moves its selection at once, by the same rule main uses. Main does the archive in the background. No "Archiving..." progress shows. On failure the thread comes back with the error under its row, as today.
- Restore from the UI lists the thread outside Archived at once, with no "Restoring..." progress. On failure the thread goes back to Archived with the error.
- "Done and archive" and "Merge and archive" hide the lead and the threads it started as soon as the user picks the option, and the window showing the lead moves on at once. The lead's run goes on in the background. The lead's archive still waits for the run to end, as today. The lead's workers are still archived at Done by the existing stand-down, as today. If the run ends without asking for the archive (for example, it was stopped), or the archive fails, the threads show again.
- Main and the window share one copy of the rules for which threads go with an archived thread and where the selection goes.
- A thread record can carry a new flag, `archivePending`. Every thread list built from the shared sidebar model leaves such a thread out: the desktop sidebar, the thread shortcuts and the phone.
- The lifecycle plugin emits a new event, `pi-gui:archive-task-pending`, when the user picks an archive option. The app accepts it only for the thread that sent it.
- **Accepted specs that change:** three archive progress scenarios in `action-feedback` are dropped, because archive no longer shows progress. Two more change from archive or restore to other row actions. OpenSpec cannot drop a scenario from a MODIFIED requirement, so five requirements are removed and added again under a slightly different name, with their other scenarios unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `action-feedback`: archive and restore from the UI show their result at once, without a pending indicator; the archive and restore examples of the progress scenarios move to other row actions or go.
- `task-archive`: accepting an archive option hides the task at once; the archive still runs after the run; the threads come back when no archive follows; the new pending event is accepted only from the thread itself.
- `sidebar-quick-answers`: "Merge and archive" from the sidebar removes the row at once instead of showing progress; a failed archive brings the row back with the error.
- `task-stages`: a new requirement: the plugin emits `pi-gui:archive-task-pending` when "Done and archive" is applied and when "Merge and archive" is picked or applied. The accepted Done card and merge requirements do not change.

## Impact

- Renderer: `apps/desktop/src/features/threads/hooks/use-thread-actions.ts`, `apps/desktop/src/app/actions/state-patches.ts`, `apps/desktop/src/app/App.tsx`.
- Shared contracts: new `apps/desktop/contracts/archive-family.ts` (moved from `apps/desktop/electron/workspace/archive-family.ts`, plus the single-thread selection rule), `apps/desktop/contracts/desktop-state.ts` (`SessionRecord.archivePending`), `apps/desktop/contracts/thread-groups.ts`.
- Main: `apps/desktop/electron/workspace/app-store-workspace.ts`, `apps/desktop/electron/application/app-store.ts`, `apps/desktop/electron/main.ts`, `apps/desktop/electron/orchestration/orchestration-runtime.ts`, `apps/desktop/electron/runtime/runtime-bridges.ts`.
- Lifecycle plugin: `plugins/lifecycle/extensions/lifecycle.ts`.
- Tests: unit tests in `apps/desktop/tests/unit/`, plugin tests in `plugins/lifecycle/test/`, and core tests in `responsive-actions.spec.ts`, `visible-action-progress.spec.ts`, `sidebar-quick-answers.spec.ts` and `archive-finished-task.spec.ts`.
- Out of scope: making main's archive steps faster; archives an agent starts (`archive_child_threads`, archive-if-idle).
