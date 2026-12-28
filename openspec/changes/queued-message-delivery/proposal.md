## Why

A user queues a message while the agent works. When the agent takes the message, it shows in the queue and in the transcript at the same time for a short moment, on the desktop and on the phone. The user cannot tell if the message was sent or still waits.

Other parts of the same moment also go wrong:

- An open edit of the message ends, and the draft the user had before the edit is lost.
- A queue change in the moment between "pi took the message" and "pi announced the message" sends the message a second time.
- An agent can show the Done card while a message from the user still waits. The user then ends the task before the agent reads the message.

This is TASK-349, a subtask of TASK-473. It includes TASK-299.

## What Changes

- A delivered message leaves the queue in the same step that puts it in the transcript. No update to the window or the phone shows it as queued after that.
- A queue change that comes late never sends a delivered message again.
- When a message is delivered while the user edits it, the edit ends without losing text. If the user changed nothing, the earlier draft and its attachments come back. If the user changed the text, the changed text stays and the earlier draft comes below it. Nothing is sent until the user presses Enter again.
- An edit from the phone that comes too late gets "The queued message is gone." and not `ok`.
- `set_stage` to done does not show the Done card while the thread has a queued message. It tells the agent to end its turn, handle the message and call `set_stage` again. This is the same when the lead decides Done.
- TASK-299 (remove one message while another is queued) already works. It gets a regression test only.

Not changing:

- Showing a message in the transcript before it is delivered, "sending" and "failed" marks, and Retry. TASK-473.7 and TASK-473.23 own them.
- The merge card.
- The iOS app and the remote protocol.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `message-ids`: a delivered message is not shown as queued and is not sent again.
- `composer-send`: an edit that is overtaken by the delivery loses no text.
- `desktop-remote-api`: the phone's queue is read together with the transcript, and a phone edit that comes too late is refused.
- `task-stages`: the Done card waits for queued messages.

## Impact

- `packages/pi-sdk-driver/src/session-supervisor.ts`, `packages/session-driver`: the late queue change and the refused late edit.
- `apps/desktop/electron/application/app-store.ts`, `conversation/app-store-composer.ts`, `conversation/session-state-map.ts`: the queue mirror and the overtaken edit.
- `apps/desktop/electron/windows/`: the order of the state push and the transcript push.
- `apps/desktop/electron/remote/phone-view.ts`: the read order.
- `apps/desktop/contracts/ipc.ts`, `electron/preload.ts`, `electron/ipc/register-desktop-ipc.ts`, `src/features/conversation/hooks/`: the window says which queued message its text was edited from.
- `crates/pi-client-core`, `crates/pi-client-wasm`: the window's side of an overtaken edit (client-core rule).
- `plugins/lifecycle/extensions/lifecycle.ts`, `src/decisions.ts`, `apps/desktop/electron/orchestration/orchestration-runtime.ts`: the Done card.
