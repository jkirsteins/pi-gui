## Why

After a restart, pi-gui starts a new agent run in every thread that was waiting on a question card. It sends each one a "pi-gui stopped while this thread waited for an answer" message. A lifecycle lead then calls `set_stage` again, runs its gates and independent checks, and shows a new card. This repeats on every restart. It wastes tokens and stacks duplicate cards. At the same time, threads that really were cut off mid-step come back idle and do not continue; only their parent hears that they were interrupted.

The user wants each thread to come back in the state it had at the quit: idle threads stay idle, threads waiting for an answer still wait, and only threads whose work was cut off continue.

There is no backlog task. The user chose to continue without one.

## What Changes

- A card that was open when pi-gui stopped (quit, kill or crash) is shown again after launch, with the same content and request id. No agent run starts. Its mark stays in the catalog until the card is answered or closed, so it comes back on every launch, once.
- Answering a card shown again sends the answer to its thread as a message from pi-gui. Only then does the thread work. Messages that reach the thread before the answer wait in its queue, as they do behind a live card.
- When the thread asks the same card again (same kind, title, options, message and tabs), the driver answers it at once with the answer the user gave to the card shown again, once. So a lead whose `set_stage` asked "Approve design" calls `set_stage` again and moves on without a second card.
- A Merge answer on a merge card shown again records the merge approval in the task state, like the live merge card does.
- A thread that was mid-step when pi-gui stopped, and is not in a paused tree, continues by itself after launch with the saved note "Resumed after pi-gui stopped: the current step was cut off before it finished.". A graceful "Quit now" counts the same as a kill or a crash.
- A parent gets no "interrupted" notice for a child that continues or waits on a card. It gets one notice when the child's run ends.
- The quit prompt counts only threads that are working, not threads waiting on a card. "Pause and quit" pauses only trees with a working thread and does not wait for card-waiting threads. A card-waiting thread in a paused tree keeps its card after launch and is not continued with a note on Resume; its answer is delivered on Resume.
- The epic workflow does not relay a lead's question again when the card is shown again after a launch, and does not record it again in the workflow thread.
- **BREAKING (behaviour)**: the launch-time "pi-gui stopped while this thread waited" message and the re-run it caused are removed.

Not changing: Pause and Resume, scheduled tasks that came due while the app was closed, how cards look and are answered in a running session, and what happens after a runtime process crash while the app runs.

## Capabilities

### New Capabilities

- `restart-resume`: what each thread does after pi-gui launches again: idle stays idle, a card comes back without a run, a thread cut off mid-step continues.

### Modified Capabilities

- `user-questions`: the requirement "A question cut off by pi-gui stopping is asked again after launch" is removed. New requirements: the answer to a card shown again goes to its thread as a message, and the same card asked again takes that answer once.
- `child-completion-notice`: a run cut off by a quit is continued and reported when the continued run ends, not reported as interrupted at launch.
- `thread-pause`: the quit prompt counts only working threads, and Pause and quit does not wait for card-waiting threads.
- `epic-workflow`: a lead's question is relayed once, also across a launch.
- `task-stages`: a Merge answer on a merge card shown again approves Done for that pull request.
- `runtime-status`: at launch the app starts runtime processes for the threads that continue or show a card again.

## Impact

- `packages/catalogs`: `takeOpenQuestions` becomes the non-destructive `listOpenQuestions`.
- `packages/session-driver`: `restoreQuestions` on the driver, `restored` on select and confirm requests, `askUser` in a question record, `restoredAnswer` in thread message details.
- `packages/pi-sdk-driver`: restoring cards from their records, the replay of a restored answer in `createDialogPromise`, no queued start while a restored card is open.
- `apps/desktop/electron/application/app-store.ts`: launch classification, the answer message, the hold, the quit count, `pauseForQuit`.
- `apps/desktop/electron/main.ts`: a graceful quit keeps working threads marked running in the catalog.
- `apps/desktop/electron/thread-pause/pause-owner.ts`, `orchestration/app-store-orchestration.ts`, `workflows/app-store-workflows.ts`.
- `plugins/lifecycle/extensions/lifecycle.ts`: the merge approval from a restored merge card.
- `apps/desktop/electron/conversation/cut-off-questions.ts`, `apps/desktop/tests/core/reask-after-restart.spec.ts` and `apps/desktop/tests/unit/cut-off-questions.spec.ts` are removed.
