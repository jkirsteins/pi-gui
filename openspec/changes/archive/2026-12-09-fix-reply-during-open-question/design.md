# Design

## Context

The user's thread "[Design] Requirements view in approval card" called `ask_user` at 09:44:14Z. The tool shows a `select` question card and waits. The user typed a reply, sent it, and it vanished. A second send failed with "Session is already streaming". The user then clicked "Neither, try another idea" at 09:52:15Z.

### Evidence from the user's run

The app ran with the lag probe on. Its log is `~/Library/Application Support/pi/lag-probe/2026-12-09T09-24-11-22166.jsonl`. It shows, in main:

| Time (Z)           | What main did                                                                                                                             |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 09:48:22, 09:49:07 | `driver:reconcileWorkspace` (window focus)                                                                                                |
| 09:49:50.1         | `ipc:pi-gui:submit-composer`, then `driver:sendUserMessage` at 09:49:50.7, in the same blocked tick as `ipc:pi-gui:update-composer-draft` |
| 09:51:27           | second `submit-composer` and `sendUserMessage` (the visible error)                                                                        |
| 09:52:20.3         | `ipc:pi-gui:steer-queued-composer-message` and `driver:replaceQueuedMessages`                                                             |

Main blocked for 250 to 500 ms per tick in this period. The message that finally reached the agent has pi timestamp 09:52:20.114 (session file line 57). It was a queued follow-up that the user steered by hand. A send after the card was answered queued it: the thread showed running again by then, and no question was open.

The footer item next to the thinking chip is the context ring (`context-meter.tsx`). It is not a loading spinner.

### Spikes (all outside the worktree, in `/tmp/reply-spike` and a copy of the repository in `/tmp/reply-fix-copy`)

1. Real runtime, scripted model, fixture tool `pick_color` (it calls `ctx.ui.select`). Send a reply while the card is open. Result: works. The thread shows running, the hint shows, and the reply steers the turn.
2. Same, then emit the window `focus` event before the reply. Result: the thread flips to `idle` within 1.5 s and the hint goes away. The reply fails with "Session is already streaming". This is the user's bug.
3. Same, but call `window.piApp.syncCurrentWorkspace()` instead of focus. Result: it returns the thread as `idle`. So any workspace sync flips it.
4. Same as 2, with a 300 ms busy loop in main every 350 ms, as in the user's run. Result: in 2 of 4 runs a send vanished: the composer was empty, no error, no row, for at least 9.5 s. An IPC log showed the order: the submit started, then the renderer's `update-composer-draft("")` ran in main, then the submit returned `composerDraft: ""` and no error.
5. A send to a cold thread after an app restart. Result: the user row shows within about 260 ms. So the wait for the session before a send is not a real invisible gap. This change adds nothing for it.
6. In the repository copy: `replaceWorkspaceSessions` keeps stored statuses. Result: after a focus and after `syncCurrentWorkspace()` the thread stays `running` with the hint. The reply steers the turn. The model's second request is `user: tool pick_color`, `assistant` (tool call), `tool` (result), `user: green please`.
7. In the copy: the busy refusal carries `code: "SESSION_BUSY"`, and the user's submit falls back to the queue path on it. Then a synthetic `sessionUpdated` with `status: "idle"` while pi waits on the card. Result: the card closes, the reply shows at once, and the model gets it in the same turn. On the unpatched build the same steps give the "Session is already streaming" error.
8. `/name` with no title, with the submit IPC answered one second late. Unpatched: the window sends `update-composer-draft("")` after the submit, and the error is gone (2 of 2 runs). Patched (the submit clears the composer without saving it): no empty save is sent, the composer shows `/name`, and the error shows. A successful send still leaves main's saved draft empty.

## Root cause

1. `SessionSupervisor.syncWorkspaceNow` (`packages/pi-sdk-driver/src/session-supervisor.ts`) builds every catalog entry with `status: runtimeSnapshot?.status ?? "idle"`, where `runtimeSnapshot` comes from the records of the process that runs the sync. Since the runtime-process change, `syncWorkspace` and `reconcileWorkspace` run in the workspace runtime (`RuntimeDriver.syncWorkspace` uses `router.requestWorkspace`). That process holds no thread. So every sync writes `idle` for every thread of the project. The window runs `reconcileWorkspace` on each focus (`AppStore.handleWindowActivation`). A thread that waits on a question sends no events, so nothing writes `running` back until the turn moves on.
2. With the thread shown idle, `App.tsx` hides the hint (`canReply`), and `submitComposerToSession` takes the idle path. It calls `driver.sendUserMessage` with no `deliverAs`, and `sendReadyMessage` throws "Session is already streaming".
3. The renderer clears the composer on submit with `setComposerDraft("")`. `useComposerDraftSync` then saves `""` after 350 ms. A plain-text submit runs outside the window's action queue, so when main is slow this save can run in main after the failed send restored the draft and set the error. `updateComposerDraft` deletes the draft and calls `clearConversationError`. The send's answer then carries no text and no error, and the message vanishes.

## Goals / Non-Goals

Goals: the thread keeps its true status through a sync; a reply sent while pi is busy is never refused; a failed send keeps its text and error.

Non-goals: the card's content and wording; other card types; a pending row while a cold thread starts (spike 5); messages from other agents to a thread the app wrongly shows idle (see below).

## Decisions

### D1. The catalog store keeps stored statuses on a sync

`JsonCatalogStore.replaceWorkspaceSessions` keeps the stored `status` of every entry that is already in the catalog. A new entry keeps the status the caller gave. This mirrors the rule the same function already has for stop marks ("a sync never sets, clears, or drops them").

Why in the store and not in `syncWorkspaceNow`: the store change runs inside `mutateState`, so it is atomic in main. A fix in the supervisor would read the catalog and write it back in two calls across the process boundary. A family process could change the status between them, and the sync would write back a stale value.

It is safe: main already resets a stale `running` at launch and after a lost process (`AppStore.markCatalogIdle`). So a sync never needs to correct a status.

Alternative rejected: run the sync in each family process. It changes routing for a status-only bug.

### D2. The busy refusal carries an error code, and the user's submit falls back to the queue path

`packages/session-driver` exports `SESSION_BUSY_ERROR_CODE = "SESSION_BUSY"` and `isSessionBusyError(error: unknown): boolean`. `sendReadyMessage` throws its existing message with that `code`. The process protocol already keeps `code` across the boundary (`packages/pi-sdk-driver/src/process/protocol.ts`).

In `submitComposerToSession`, for the user's own submit of a message that is not a runtime slash command, a failed idle-path send whose error is a busy error runs the same code as the running path. That code queues the message with `composerDelivery`, so an open question closes and the reply steers. `sendMessageToSession` has already removed its optimistic row when it throws, so nothing is shown twice.

Why act and recover instead of asking pi first: asking first leaves a gap between the check and the send. The refusal comes before pi changes anything (`sendReadyMessage` throws before it touches the record), so recovering from it is safe.

Alternative rejected: let the driver queue a busy send by itself. The driver does not know about main's open questions or the optimistic row, so the reply would not close the card.

### D3. Messages from other agents keep today's path

`send_message_to_thread` and schedules go through `launchPromptDelivery`, which expects a started run or a reply. Queuing them on a busy refusal would make that function report a failure. With D1 the app's status is right in the case we found, so this change leaves agent messages alone. Backlog task TASK-263 tracks the remaining gap.

### D4. Sending does not save the cleared composer

`useComposerDraftSync` gets `clearComposerDraftForSubmit()`. It cancels the pending debounced save, sets the local draft to `""`, and marks that edit as saved, so no `""` save is sent. `submitComposerDraft` in `use-session-composer.tsx` calls it instead of `setComposerDraft("")`. Main already clears the saved draft on every path that accepts a message (`submitComposerToSession` running path, `sendMessageToSession`, `finishComposerCommand`, the extension-command path). Spike 8 confirmed both the failure and the success case.

Alternative rejected: make main ignore a draft save that arrives during a submit. Main cannot tell a stale save from the user clearing the composer on purpose.

## Risks / Trade-offs

- A thread's `running` status now survives a sync even if its runtime lost it without main noticing. Main's resets at launch and after a lost process cover the known cases.
- Running the e2e specs inside a pi thread needs `PI_GUI_PROCESS_ROLE`, `PI_GUI_RUNTIME_CONFIG`, `PI_SESSION_FILE`, `PI_SESSION_ID` and `PI_GUI_LAG_PROBE` unset first.
