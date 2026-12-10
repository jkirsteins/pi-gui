## Context

All findings below come from reading the code in this worktree.

- `WindowOwner` (`apps/desktop/electron/windows/window-owner.ts`) has one `SerializedActionQueue` for all windows. `runStateAction` runs its action inside that queue. `runImmediateStateAction` runs the action at once and only publishes the result.
- In `register-desktop-ipc.ts`, `run` maps to `runStateAction` and `immediate` maps to `runImmediateStateAction`. Selecting a thread and most other window actions go through `run`.
- The `submitComposer` handler picks `run` when `owners.conversation.composerSubmitNeedsSenderView(target, text)` is true, and `immediate` otherwise.
- `composerSubmitNeedsSenderView` (`apps/desktop/contracts/composer-commands.ts`) returns true for any text that starts with "/" while the thread's commands are unknown (`sessionCommandsBySession` has no entry for the thread). The entry is missing until the thread's session is opened in its runtime process, so it is missing while pi starts.
- `submitComposerToSession` (`app-store-composer.ts`) calls `store.ensureSessionReady(sessionRef, { refreshCommands: text.startsWith("/") })` for a user submit. `ensureSessionReady` opens the session in the runtime process (`driver.openSession`), subscribes, and loads the commands with `refreshSessionCommands`. It resolves only when the runtime process is ready. So the slash command waits for pi inside the queue, and every later queued action waits behind it.
- `ensureSessionReady` is already called outside the window queue elsewhere: `app-store-orchestration.ts` hydrates child threads with it in parallel. `ensureSessionSubscribed` checks and sets its subscription map with no await in between, so two concurrent calls subscribe once.
- "Starting pi..." comes from the runtime family status. It shows for every thread of a family whose process has started and is not ready. It does not depend on the window queue, so it keeps showing while the command waits outside the queue.
- The TASK-257 report reproduced the freeze in Electron: with the start gate held, a click on thread B switched at once. After `/record-run` was sent in thread A, the click on B did nothing until the gate was released.
- Correction found during build: selecting a thread changes the header title at once, but it does not release the queue at once. `selectSession` -> `selectSessionFast` -> `hydrateSelectedSessionAfterSelection` calls `ensureSessionReady` for the selected thread inside the queue. If that thread's family is starting, the queue is held until pi is ready, so a later action such as opening Settings waits. This is out of scope here and is tracked by TASK-281.8 ("Selecting a thread whose pi is starting holds the window action queue"). The new test therefore opens Settings before it selects B.
- Because of this, TASK-257's first acceptance criterion (switching threads and other window actions happen at once) is fully met only once TASK-281.8 lands. This change removes only the hold caused by the waiting slash command.
- The renderer (`use-session-composer.tsx`) clears the composer at once and does not block other input while `submitComposer` is pending.

## Goals / Non-Goals

**Goals:**

- The wait for a starting pi happens outside the window queue.
- Once pi is ready, the command takes exactly the path it takes when pi was ready at send time.

**Non-Goals:**

- No timeout and no error when pi never starts.
- No change to how an extension or local command may change the selection after it runs.
- No change to the queue hold while a thread of a starting family is selected and its history loads. TASK-281.8 tracks it.

## Decisions

1. **Wait first, then choose the dispatch.** The `submitComposer` IPC handler first awaits a new owner method `waitForComposerCommands(target, text)`. Then it calls `composerSubmitNeedsSenderView` as today. The commands are now known, so the decision is exact: an extension or local command goes through `run`, a skill, a prompt template or plain text goes through `immediate`. The rest of the submit is unchanged.
   - Alternative: let the queue entry only record the pending command. Rejected: it needs a new pending-command store and a second dispatch path. Waiting before the dispatch reuses the existing path.
2. **`waitForComposerCommands` waits only when it must.** It awaits `store.ensureSessionReady(sessionRef, { refreshCommands: true })` only when all of these hold: a target exists, the trimmed text starts with "/", the session is in state (`store.sessionFromState`), the composer is not blocked (`store.mcpSendBlock` returns nothing), and `sessionCommandsBySession` has no entry for the thread. Otherwise it returns at once. Ordinary prompts never wait here.
3. **The inner `ensureSessionReady` call stays.** `submitComposerToSession` still calls it. After the wait the session is open and subscribed, so the inner call only refreshes the commands once more. This keeps one code path for "pi was ready" and "pi became ready".
4. **Errors are not caught.** If the wait throws, the IPC call rejects. The renderer then gives the text back to the composer, as it does today when `ensureSessionReady` throws inside the queue.
5. **Send order is unchanged.** `composerSendOrder.noteSend` still runs before the wait, so a late draft write from thread A is still dropped.

## Risks / Trade-offs

- [The user moves to thread B, then an extension command from A runs and changes the selection] -> Accepted by the user. The command runs as it would have if pi had been ready.
- [Two submits of slash commands in the same thread while pi starts] -> Both wait outside the queue. Each then runs once, in the order their waits end. Both waits end on the same ready signal, so the order follows the send order in practice. No new guard is added.
