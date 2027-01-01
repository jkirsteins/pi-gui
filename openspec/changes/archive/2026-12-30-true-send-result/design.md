## Context

`actOnCommand` in `apps/desktop/electron/remote/phone-commands.ts` starts the submit and returns `ok` at once. `sendComposerSubmit` in `app-store-composer.ts` turns most failures into the thread's error and resolves, and it resolves only when the whole turn ends. So neither its start nor its end is a usable answer.

The window already gets a true answer: its submit call returns the state with `actionError`, and main puts the text back as the draft. The core is not told that the send failed: `send_settled` in `crates/pi-client-wasm/src/client.rs` settles with `ok` for every answer that has a state, and always with no reason.

## Spike results (2026-12-28)

Run in a clone at 64e470666, on real pi sessions with a scripted model. The driver passed `onAccepted` to pi's `prompt()` option `preflightResult`.

| Case | Result |
| --- | --- |
| Reply held | accepted while the reply was held; the call resolved at the end |
| Held in an extension's `input` or `before_agent_start` hook | not accepted until the hook ended |
| Message handled by an extension's `input` hook | accepted, resolved |
| Stop while in either hook | accepted and in the session once the hook ended |
| No API key | rejected with "No API key found for ids-test.", never accepted |
| Model answers with an error | accepted, resolved; the message is in the session |
| Sent while manual compaction is held | rejected at once with "Cannot submit a prompt while compaction is in progress. Wait for compaction to finish and retry.", never accepted, not in the session; the same id sent again after the compaction is accepted |
| pi compacts by itself before the prompt | not accepted while compaction was held, then accepted, resolved, in the session with its id |
| pi compacts by itself after a reply | a direct send is rejected with "Session is already streaming"; a queue write resolves at once, and the message is in the session with its id after the compaction |
| Sent while an `agent_settled` hook is held (pi defers the prompt) | the call resolves at once and is not accepted; after the hook, accepted and in the session with its id |
| The same, and pi then finds no API key | the call has already resolved; never accepted, not in the session. The refusal rejects the call of the earlier message |

Over the process boundary, with the forked runtime fixture and a callback inside the options object:

| Case | Result |
| --- | --- |
| Accepted, call ends at once or 200 ms later | accepted, then resolved |
| Process killed before the accept | rejected with `RuntimeExitedError`, never accepted |
| Process killed after the accept | accepted, then rejected with `RuntimeExitedError` |

In the real app, with decision 2 patched in, and with today's rule for comparison. The user sends a message in the window, and an extension kills pi's process:

| Case | Today | With decision 2 |
| --- | --- | --- |
| Killed in the `input` hook, before the accept | empty composer, no error, text lost | composer shows the text, alert "The pi runtime process exited" |
| Killed in the `message_end` hook, after the accept | empty composer, no error | the same as today |

The last row of the first table is a false `ok` if a resolved call counts as accepted. Decision 1 prevents it. With that rule patched in, both deferred cases reject with "Session is already streaming", the earlier message's call is not touched, and a queue write in that moment is delivered after the hook. All 359 driver tests pass.

In the real app, a message sent from the composer while an `agent_settled` hook is held:

| Case | Without the rule | With the rule |
| --- | --- | --- |
| The app shows the thread running, which it does until pi has settled | queued, then delivered | the same |
| The app was told that the thread is idle | sent directly, pi defers it | queued, then delivered |

So the desktop reaches pi's deferral only when the app shows a thread as idle too early. The app already has a fallback for that state.

Also measured, with Decision 3 patched into `phone-commands.ts`: a repeat from a second connection shares the open answer and submits once, and Stop is answered while a send is open. In the real app, a model error (HTTP 400) shows as an error row in the transcript.

## Decisions

### 1. The accept point is pi's `preflightResult`

`sendUserMessage(ref, input, options?: { readonly onAccepted?: () => void })` in the driver interface (`packages/session-driver/src/types.ts`), `pi-sdk-driver.ts`, `session-supervisor.ts` and `runtime-driver.ts`. The supervisor calls it from `preflightResult`, for every disposition. It wraps the call as `Promise.resolve(onAccepted?.()).catch(() => undefined)`, because over the wire it returns a promise that rejects when main is gone. `RuntimeClient.encodeParam` already carries functions, so the runtime protocol does not change.

A send with `onAccepted` never lets pi defer it. In `sendReadyMessage`, when `onAccepted` is given, the message is not an extension command and `record.runAwaitingSettle` is true, the supervisor throws the same busy error as for a streaming session. Main's fallback then queues the message, and the queue starts it after pi has settled. So a prompt call with `onAccepted` resolves only after the accept. Sends without `onAccepted` stay as they are, because no one waits for their accept.

Rejected: "the thread shows running" and `onDispatched`, because pi can still refuse after both. Also rejected: the end of the call, because that is the end of the turn.

### 2. Main has one outcome per message

`SendAttempt` stays the one place that knows the outcome. `failed(reason?: string)` gets the reason, from `describeStoreError`. `submitComposerToSession` makes an attempt for every submit, also one without a message id, and gives `SubmitOptions` an `onOutcome?: (error?: string) => void`. The first of these calls it, once:

- `taken()`: from `onAccepted`, or when `replaceQueuedMessages` resolves. This covers a running, paused or low-disk thread and the "Session is already streaming" fallback.
- `failed(reason)`, or the submit rejects: the reason.
- The submit resolves with neither: accepted. No phone message gets here, because of the rule in Decision 1.

`sendMessageToSession` gets `onAccepted` and passes it to the driver. `sendComposerSubmit` gives it `markTaken`. Because `taken` is now early, an error after the accept no longer frees the id.

The catch branch for a cut-off run (`sentAsPrompt && consumeInterruptedRun`) returns with no error, on the assumption that the message was taken. It must now also require `taken`. Always call `consumeInterruptedRun` there, so the marker is cleared. A crash before the accept then takes the normal failure path, which already appends the text to a draft that the crash handler filled. This is the one visible change in the window: the text is no longer lost.

### 3. The phone's answer is that outcome

The conversation owner gets `submitPhoneMessage(ref, text, deliverAs, attachments, messageId): Promise<void>`. It resolves when the message is accepted and rejects with the reason; `AppStore.submitPhoneMessage` only calls it. In `phone-commands.ts`, both `run(() => host.submit(...))` calls become `host.submit(...).then(() => commandResult(id), (error) => commandResult(id, <message>))`. `run` stays for `stop`.

Repeats need no new code. `answering` is module state, so a repeat after a reconnect shares the unfinished answer (measured). `hasMessage` is asked only when no answer is open, and then the message is accepted or free. Commands do not wait for each other, so Stop still works while a send is unanswered (measured). `PhoneView` drops an answer for a session that ended.

A model error after the accept (for example a provider error) is part of the reply and shows in the transcript. The answer stays `ok`.

### 4. The core keeps failed messages

In `crates/pi-client-core/src/outgoing.rs`:

- `pub struct Failed { id, thread, text, reason }`, held in `Outgoing` as a `Vec<Failed>`, oldest first, in memory only like drafts.
- `begin` gets the message id too. In the window the pending id is the send number, so the two differ. On the phone both are the command id.
- `settle` with `ok` false adds the message, unless its text is blank. Without a reason it uses "The message was not sent.". Above 50 it drops the oldest.
- `failed(thread)` lists a thread's messages; `drop_failed(id)` and `clear_failed()` remove them. `clear()` leaves them.

Window: main's `submitComposer` returns the state with an optional `sendError`, set from `onOutcome`, next to `actionError` in `desktop-state.ts`. It is needed because `actionError` can also name a step that failed after the message was accepted. `sendError` appears only when `actionError` does, so `desktop-app-state.ts` drops both in the same branch. The hook passes `outcome.state?.sendError` to `windowCore.sendSettled`. The core counts the send as failed when there is a `sendError` or no state. `restore` stays as it is; when the text it put back is the failed message's text, the core drops the message. The window's half is in this change because of the user's decision of 2026-12-26: one core code for both surfaces, and the same outcome in the window as on the phone (see the proposal). No view shows the kept message yet; TASK-473.7 shows it.

TASK-473.7 adds what it needs for Retry, and TASK-473.24 the attachments. Neither is prepared here.

### 5. Interim put-back on the phone (TASK-473.7 removes it)

One function in `crates/pi-remote-core/src/app.rs`, `put_back_failed`. It does nothing if no thread is open, the thread's draft is not empty, or `open_edit()` is set. Otherwise it takes the thread's newest failed message, drops it from the core, sets the composer error, and calls `drafts.edit` and `composer.fill`.

It has two callers: the `outgoing.settle` branch of `CommandResult`, after `set_result`; and `open_thread`, after `composer.clear()` and `keep_recent`. After it, the text is a normal draft with the normal draft rules.

Swift needs no change. `ComposerBar.swift` already takes a new `fill` and shows `composer.error`, and `ThreadScreen` starts from `composer.draft` and has `.id(thread.id)`.

`clear_failed()` runs where the pairing ends: `unpair` and `refused` in `connection.rs`.

## Risks / Trade-offs

- The phone waits longer for its answer: until pi is started and the hooks ended. If the connection is lost in that time, the phone shows "Not confirmed" and its text is gone, as today, but the chance is higher. TASK-473.7 owns this.
- A phone message sent during a manual compaction gets `ok` false with pi's reason. Today it gets `ok` and is lost. During pi's own compaction before a prompt, the answer waits until the compaction ends.
- An extension hook that never ends leaves the phone's send pending until pi's process or the connection ends. The window has the same wait today.
- While a send waits, the phone's queue actions stay off (`can_change_queue`), now for longer.
- An installed phone app gets the true answer and the error without an update. Keeping the text needs the new app.
- pi saves a user message a moment after it accepts it. A crash in that moment loses the message after `ok`. The spike hit it by killing the process in the `message_end` hook. The window loses it the same way today. This change does not report it; TASK-473.7 owns it.
- Failed messages are in memory only. They are gone when the app quits.

## Review bar

The checks prove:

- Main's answer for a direct, queued, refused and repeated phone message, on the real conversation owner with a fake driver.
- That a message sent while pi settles is refused as busy, so main queues it and it is never a false `ok`.
- The accept point on real pi, and in the running app over the relay with the real runtime process: no answer while pi is held, `ok` before the reply ends, `ok` false after a crash.
- The window's composer text and error after a crash before the accept, in the running app.
- The kept failed message in the core for both surfaces, and the phone's interim put-back.

The checks leave out:

- A Swift test. No Swift changes, and the core tests check the fill, draft and error that the views show.
- That the window's hook passes `sendError` on. Nothing in the window shows it before TASK-473.7; the type checker requires the argument.
- Compaction. The spike measured it, and no code in this change is special to it: the message is refused, waits or is queued like in the checked cases.
- A lost connection before the answer, attachments of a failed send, and a crash after `ok`. They are out of scope.

A review finding outside these points is not a reason to block, unless it shows a wrong answer to the phone, a lost text on a failed answer, or a changed window send.
