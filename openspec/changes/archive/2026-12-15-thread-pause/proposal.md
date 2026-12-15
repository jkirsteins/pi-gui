## Why

Quitting pi-gui while threads run cuts their work off in the middle of a step. The user wants to stop work safely: let each thread finish its current step, stop it in a state it can resume from, and continue it after the app restarts. Then the app can be shut down without losing work.

## What Changes

- A top-level thread whose tree has running work gets a **Pause** button in its thread header. Pausing waits for the current step to finish. A step is one model reply plus the tool calls it made. After the step's tool results are saved, the run ends instead of making the next provider request.
- The pause covers the whole tree: the thread's child threads, their children, and an epic workflow's subtask leads. A paused workflow starts no new subtask lead.
- While steps finish, the threads show "Pausing - finishing current step" in their sidebar row and thread header. The top-level thread's header offers **Stop now**, which interrupts the current steps at once. The tree still ends up paused and resumable.
- A paused thread shows "Paused" in its sidebar row and thread header, in a neutral look, not the error colour. The top-level thread's header has a **Resume** button. A child's header says which top-level thread is paused and links to it. Children have no pause or resume buttons.
- A paused tree starts nothing until Resume, not even for the user's own message. Messages to its threads wait. The user's messages and scheduled task runs show as queued. Thread messages (`send_message_to_thread` messages, child completion notices, epic workflow and pi-gui messages) follow the app's rule for thread messages: they never show in the queued list or the composer, and appear as their collapsed transcript row once delivered. A paused epic workflow starts no new subtask lead. The workflow sends its leads no other messages, so nothing else reaches a running lead. On Resume, each thread whose run the pause ended continues. Thread messages arrive first, in the order they came, then the user's messages and scheduled runs in queue order, each exactly once.
- If an extension asks pi to continue a run at its end, that continue still makes one more step, which ends the same way.
- **Pause all** in the sidebar pauses every top-level tree with running work. While any tree is paused, the sidebar shows "N paused threads" with **Resume all**.
- Quitting while any thread runs shows a prompt like Transmission's. It names how many threads run and says they will finish their current step, be paused, and can be resumed after restart. Buttons: **Pause and quit** (default), **Quit now**, **Cancel**. After Pause and quit, a notice "Waiting for N threads to finish their step..." stays up with **Quit now**. The app quits on its own when every thread has paused.
- Pause state is saved in a new file, `thread-pauses.json`. The waiting messages of a paused tree, attachments and thread messages included, are saved too, one file per thread under `thread-pause-queues/`. After a restart, paused trees come back paused with their messages still waiting (the user's shown as queued, thread messages out of sight), and never resume on their own. Resume delivers them as within one run.
- A runtime crash still moves the user's queued messages into the composer, except in a pausing or paused tree: there every waiting message stays waiting and saved for Resume.

### Decisions made for the user

These were not asked. They are shown here so the user can change them on the approval card.

1. A thread whose step was cut off by **Stop now**, or by **Quit now** during the pause wait, comes back paused. On Resume it gets a saved note in its session, "Paused: the current step was stopped before it finished.", so the model knows the step was cut off. This works like the existing runtime crash note.
2. Quitting when no thread runs (only paused or idle threads) shows no prompt.
3. A paused thread holds no turn slot, and the turn gate does not count it.
4. **Quit now** in the first quit prompt keeps today's quit: nothing new is paused, and the app exits within 5 s. Only Quit now during the pause wait leaves the waiting trees paused.
5. On Resume, a thread whose run the pause ended cleanly continues with a short visible note, "Resumed after a pause.". Pi has no public way to continue a run without a message; a note-triggered run is the public way (see design.md, Spike).
6. Resume counts as the user's start, so the continued runs start at once even over the turn limit.
7. "Pause" shows when the top-level thread or any thread in its tree is running.
8. A thread whose runtime crashes during a pause stays in the tree, cut off. On Resume it gets both the crash note and the cut-off note.
9. A saved queue file that cannot be read is left unchanged, and Resume of its tree fails with an error that names the file. Other trees still pause and resume.
10. On Resume, a thread whose run the pause ended gets its waiting thread messages in the same model request as the Resume note, right after it, as the app already does for a thread message held for the next run. Its user messages and scheduled runs follow in later requests.
11. A thread message that a Stop held for the thread's next run before the pause is saved with the paused tree too, ahead of the thread's other waiting thread messages, so a restart does not lose it. After a restart it waits like the thread's other thread messages.
12. A paused thread shows no sign that thread messages wait for it (the user's choice; no "messages waiting" hint).
13. Every thread of a paused tree shows "Paused", also a child that was idle when the pause began (the user's choice, as in their decision 5). A thread still finishing its step shows "Pausing - finishing current step" until its run ends. The top-level thread shows "Pausing" until every thread of its tree has stopped. Resume still continues only the threads whose run the pause ended.
14. The banner "N paused threads" counts top-level threads whose whole tree has stopped, not their child threads.

## Capabilities

### New Capabilities

- `thread-pause`: pausing and resuming a top-level thread's tree at step boundaries, the pausing and paused display, Pause all and Resume all, the saved pause state and saved queues, and the quit prompt that pauses running threads.

### Modified Capabilities

- `turn-slots`: the user's own start no longer passes at once in a paused tree; it waits for Resume.
- `child-completion-notice`: a run that a pause ended is not over, so it sends no notice at the pause, at quit or after a restart; its notice comes when its continued run ends.
- `app-quit`: the 5 s exit holds when no thread runs, and after Quit now in the quit prompt.
- `runtime-recovery`: a crash no longer moves the user's queued messages of a thread in a pausing or paused tree into its composer; they stay queued for Resume. Thread messages in such a tree stay saved and out of sight, and reach the model with Resume's run, as jk's rule for a thread message waiting at a crash says.

## Impact

- `packages/pi-sdk-driver/src/session-supervisor.ts`: end a run at the step boundary through pi's public `agent.finishTurn` hook, keep pi's own queue empty while a pause is requested, resume a run with a note, and Stop that keeps the queue. New session methods in `packages/pi-sdk-driver/src/process/protocol.ts` and `packages/session-driver/src/types.ts`.
- `apps/desktop/electron/turn-gate/turn-gate.ts`: hold every start of a paused tree.
- New `apps/desktop/electron/thread-pause/`: the pause store (`thread-pauses.json` and `thread-pause-queues/`) and the owner of tree pause state.
- `apps/desktop/electron/application/app-store.ts`: restore saved queues at startup, skip the crash move to the composer for paused trees, and save held thread messages with the paused tree.
- `apps/desktop/electron/thread-pause/pause-store.ts`: the saved-queue decoder accepts jk's `literal` mark and app-sender thread message details.
- `apps/desktop/electron/conversation/app-store-composer.ts`: messages to a paused tree are queued.
- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: no completion notice for a run a pause ended.
- `apps/desktop/electron/workflows/`: a paused workflow starts no lead.
- `apps/desktop/electron/main.ts`: the quit prompt and the pause wait.
- Renderer: thread header chip, sidebar indicators, Pause all, paused banner, quit wait notice. New fields in `apps/desktop/contracts/desktop-state.ts` and new IPC calls in `apps/desktop/contracts/ipc.ts`.
- `apps/desktop/tests/helpers/electron-app.ts`: the harness answers the thread quit prompt with Quit now, so existing tests keep today's quit.
- `docs/architecture.md`: the new persisted files.
