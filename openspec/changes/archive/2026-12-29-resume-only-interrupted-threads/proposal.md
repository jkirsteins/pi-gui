## Why

After a restart, pi-gui starts a new agent run in every thread that was waiting on a question card. At launch it sends each one the message "The app stopped while this thread waited for an answer... Ask each question again now". A lifecycle lead then calls `set_stage` again, runs its gates and independent checks, and shows a new card. This repeats on every restart. It wastes tokens and stacks duplicate cards. The quit prompt also counts these waiting threads as running, and "Pause and quit" waits for them forever, because a thread blocked on a card never ends its step.

The user wants a thread that waits for an answer to still wait after a restart, with no run. There is no backlog task. The user chose to continue without one.

## What Changes

- **A card open when pi-gui stopped is shown again** after launch (quit, kill or crash), with the same id and content and no run. Its mark stays in the catalog until the card is answered or closed, so it comes back once on every launch.
- **The answer goes to the thread** as one message from pi-gui. Only then does the thread work. Messages from other threads, agents, schedules and the app that reach the thread meanwhile wait in its queue, behind the answer. The user's own message, from the window or the phone, is a reply as for a live card: it closes the restored card without an answer and reaches the thread.
- **The same card asked again takes that answer once**, with no second card. So a lead whose `set_stage` asked "Approve design" calls `set_stage` again and moves on.
- **A restored merge card** puts the pull request in the merge queue on a Merge answer, as the live card does.
- **Task leads (jk's "continue cut-off leads")**: a lead that shows a card again gets only the card, no "The app stopped while this thread was working" message. A lead cut off mid-step with no card keeps that message.
- **Child notices**: a child that shows a card again is not reported to its parent as `interrupted` at launch. Its notice comes when the run started by the answer ends. Other cut-off children are reported as today.
- **The quit prompt counts only working threads** (running, no open dialog). "Pause and quit" pauses and waits only for their trees. A card thread of a paused tree keeps its card and is not continued with a note on Resume.
- **The epic workflow** does not relay or record a restored card again.
- **A failed send's text stays with its own thread.** When a send settles without being taken after the user switched to another thread, the window's composer no longer puts the text into the shown thread's draft. Main hands it back to the thread it was sent to. This was found while making `jk`'s scenario "Pause and quit waits for the step..." pass: a send cut off by the quit put its text into the wrong thread's draft.
- **BREAKING (behaviour)**: the launch message that asked cut-off questions again is removed.

Not changing: Pause and Resume, scheduled tasks, cut-off workers' notices, cut-off leads without a card, threads that were mid-step but are not leads (they still come back idle), and cards in a running session.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: "A question cut off by pi-gui stopping is asked again after launch" is removed. Added: a card is shown again; its answer goes to the thread; the same card asked again takes the answer once.
- `task-state`: a lead that shows a card again gets no cut-off message.
- `child-completion-notice`: a child that shows a card again is reported when the answer's run ends.
- `thread-pause`: the quit prompt and Pause and quit count only working threads; a card thread of a paused tree is not continued with a note.
- `epic-workflow`: a card shown again is sent and recorded once.
- `task-stages`: a Merge answer on a restored merge card joins the merge queue.
- `shared-client-core`: a failed send's text goes back only to its own thread's composer.

## Impact

- `packages/catalogs`: `takeOpenQuestions` becomes `listOpenQuestions`.
- `packages/session-driver`: `restoreQuestions`, `restored` on requests, `askUser` and `decisionType` in question records, `restoredAnswer` in thread message details.
- `packages/pi-sdk-driver`: restoring cards, the replay in `createDialogPromise`, the queue hold.
- `apps/desktop/electron/application/app-store.ts`: launch, answer delivery, quit counts. New `working-threads.ts` and `restored-cards.ts`. `conversation/cut-off-questions.ts` loses its question part.
- `apps/desktop/electron/main.ts`, `thread-pause/pause-owner.ts`, `orchestration/app-store-orchestration.ts`, `workflows/app-store-workflows.ts`.
- `plugins/lifecycle/extensions/lifecycle.ts`.
- `crates/pi-client-wasm/src/client.rs` (`restore`) and its test in `crates/pi-client-wasm/tests/client_core.rs`.
- Tests: `apps/desktop/tests/core/reask-after-restart.spec.ts` is deleted; `apps/desktop/tests/unit/cut-off-questions.spec.ts` changes.
