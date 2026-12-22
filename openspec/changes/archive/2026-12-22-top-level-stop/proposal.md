## Why

Stop does not do what the user expects in a tree of threads.

- Stop ends the run of the thread you are viewing and of its direct children only. Threads deeper down keep running. Epic workflow subtask leads are never reached, because they are not orchestration children of the workflow thread.
- When a sub-thread's run ends, its parent gets a "[Worker run ended]" notice. That notice wakes an idle parent, and the parent restarts the worker. So a Stop on a sub-thread is undone at once.

## What Changes

- **No Stop on sub-threads.** A sub-thread is any thread that is not top-level, by the rule Pause already uses (`isTopLevel` / `pauseRootOf` in `apps/desktop/electron/thread-pause/pause-tree.ts`): child threads at any depth (lifecycle designers, implementers, reviewers and the like), epic workflow subtask leads, and every thread below a lead.
  - Main marks each sub-thread's session record with `subThread: true`.
  - The desktop composer shows no "Stop run" button on a sub-thread. Enter in an empty message box, which stops a run today, does nothing there.
  - Main refuses a cancel-run request for a sub-thread from any route (window IPC or phone) and changes nothing.
  - The phone's `stop` command for a sub-thread gets an error result: "Stop works only on a top-level thread." The phone asks main's thread links whether the thread is a sub-thread (`isSubThread`), not the `subThread` mark of its snapshot row, because a refresh can replace the rows before the marks return.
- **Stop on a top-level thread stops the whole tree.** Every thread below it, at every depth, including workflow subtask leads and their workers: the same tree Pause uses (`pauseTreeOf`). For every thread of the tree, the top included: a start waiting at the turn gate is dropped, its open questions are closed (a workflow lead's too, so no extension code waiting on a question keeps the run alive), its run ends and the user's queued messages are dropped. Each thread below the top also has the run-ended notice owed to its parent forgotten. For those threads these are the steps `stop_child_thread` already takes (`stopThreadRunIfBusy` with `dropNotice`). Thread messages wait for the next run, as with Stop today.
- **A Stop wakes no one.** Because every notice in the tree is forgotten before that thread's run is cancelled, no parent in the tree gets a "[Worker run ended]" notice from the Stop.

Unchanged:

- Pause, Stop now and Resume, on top-level threads only.
- The agent tool `stop_child_thread`, so a lead can still stop its own worker.
- The user can still type into a sub-thread, and a new message starts a run as today.
- `setChildSupervisionLoop` with the gate `stop` still cancels a child's run and keeps its notice. No window control calls it. It is now the only way a notice reports `stopped`, so the `stopped` notice scenario uses it.
- Scheduled tasks bound to a thread of the tree still start runs when due.

Out of scope: a "stopped stays stopped" mark, hiding the Stop button in the iOS app (it now gets the error), and backlog tasks.

## Capabilities

### New Capabilities

- `thread-stop`: which threads offer Stop, main's refusal for sub-threads (window and phone), the tree Stop on a top-level thread, and that it sends no notice.

### Modified Capabilities

- `child-completion-notice`: the `stopped` status no longer comes from the user stopping a child (that is no longer possible). Its scenario now stops the child through `setChildSupervisionLoop`.
- `thread-pause`: the scenario "A crash during a pause keeps the queue and Resume delivers it once" stopped child C with C's Stop button, which no longer exists. It now uses `stop_child_thread` from A, which takes the same steps.

## Impact

- `apps/desktop/electron/thread-pause/pause-tree.ts`: new `subThreadKeys(topology)`.
- New `apps/desktop/electron/thread-pause/tree-stop.ts`: `stopTree(host, ref)`, plain logic over a small host.
- `apps/desktop/electron/application/app-store.ts`: `cancelCurrentRun` uses `stopTree`; the session projection sets `subThread`; new `isSubThread(ref)` and the composer store call `closeQuestionsForStop`.
- `apps/desktop/electron/conversation/app-store-composer.ts`: Stop closes questions with `closeQuestionsForStop`, with no workflow-lead skip.
- `apps/desktop/contracts/desktop-state.ts`: `SessionRecord.subThread?: true`.
- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: `cancelChildRunsForParent` is removed (its only caller is `cancelCurrentRun`).
- `apps/desktop/electron/remote/phone-commands.ts`: refuses `stop` for a sub-thread, asking the new host call `isSubThread`; `apps/desktop/electron/main.ts` wires it to `AppStore.isSubThread`.
- `apps/desktop/src/features/conversation/composer-panel.tsx` and `hooks/use-session-composer.tsx`: no Stop on a sub-thread.
- Tests: new `apps/desktop/tests/unit/thread-stop.spec.ts` and `apps/desktop/tests/core/thread-stop.spec.ts`; one new test in `apps/desktop/tests/unit/phone-commands.spec.ts`; one new test each in `apps/desktop/tests/core/turn-gate.spec.ts` and `apps/desktop/tests/core/epic-workflow.spec.ts`; changed tests in `apps/desktop/tests/core/child-completion-notice.spec.ts` and `apps/desktop/tests/core/thread-pause.spec.ts`.
- No change to the session driver, the remote protocol, the iOS app or the lifecycle plugin.
