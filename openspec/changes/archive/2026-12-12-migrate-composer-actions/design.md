# Design

## Context

See proposal.md - Why. The shared action helper from TASK-204.2 lives in `apps/desktop/src/app/actions/`:

- `action-tracker.ts`: one status per key (idle, pending, failed). `begin` returns `null` for a key that is pending. `settle` ignores a ticket that no longer owns its key.
- `use-desktop-actions.ts`: `createStateActionRunner` begins, calls `run()`, applies main's answer, and settles. It never rejects. It returns `skipped`, `succeeded` or `failed` (with main's state when main answered with `actionError`).
- `action-feedback.tsx`: `ActionPendingIndicator` (a `role="status"` spinner named by the label) and `ActionErrorAlert` (a `role="alert"` with a Dismiss button).

The composer hook `apps/desktop/src/features/conversation/hooks/use-session-composer.tsx` has 10 `updateSnapshot(setSnapshot, ...)` call sites (send, stop, pick, remove attachment, edit queued, cancel queued edit, delete queued, steer queued, and two `addComposerAttachments` sites). `updateSnapshot` sets the renderer's `lastError` on a rejected request and rethrows.

## What was checked before this design

| Assumption                                                                                             | How it was checked                                                                                                                                                                                                                                                         | Result                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Main answers a new-turn send only at the end of the turn.                                              | Read `submitComposerToSession` in `apps/desktop/electron/conversation/app-store-composer.ts`, `sendCheckedMessage` in `packages/pi-sdk-driver/src/session-supervisor.ts`, and `AgentSession.prompt` / `_startRun` in pi's `dist/core/agent-session.js` (primary checkout). | True. `prompt` awaits `_startRun`, which awaits `agent.prompt` and its continue loop.                                                                                                                                                                                                                                                                                                                                                     |
| The thread shows as running before main answers.                                                       | Read `sendCheckedMessage`.                                                                                                                                                                                                                                                 | True. The driver sets `status = "running"`, saves and emits `sessionUpdated` before it calls `session.prompt`.                                                                                                                                                                                                                                                                                                                            |
| A send can fail after the thread showed as running.                                                    | Read `AgentSession.prompt`.                                                                                                                                                                                                                                                | True. `_validateModelAndAuth` (no model, no API key, failed OAuth) and `_prepareRun` throw after the driver emitted running. The driver then emits `failed` and rethrows. Main's catch puts the text back as the thread's draft and answers through `withSessionError`, which records `actionError`. So this "late failure" is reachable. Errors later in the turn (provider errors) do not reject `prompt`; they show in the transcript. |
| A follow-up or steer to a running thread is answered quickly.                                          | Read `queueForRunningTurn` in `app-store-composer.ts`.                                                                                                                                                                                                                     | True. It writes the queue and returns `refreshState` without waiting for the turn.                                                                                                                                                                                                                                                                                                                                                        |
| `run()` is called in the same tick as the runner call.                                                 | Read `createStateActionRunner`.                                                                                                                                                                                                                                            | True. `begin` and `run()` run before the first `await` settles. So work done inside `run` does not happen when the start is skipped.                                                                                                                                                                                                                                                                                                      |
| The second click of a double click can be told apart, also when the button changed between the clicks. | Spike in `/tmp/spike-204-6/detail.cjs` with Playwright and headless Chromium 1248: a button whose label changes from "Send message" to "Stop run" 10 ms after the first click.                                                                                             | Second click of `dblclick`: `detail` 2. A click, a 60 ms wait, then `mouse.down/up({ clickCount: 2 })`: first `Send message:1`, then `Stop run:2`. `dispatchEvent('click', { detail: 2 })`: 2. Keyboard Enter on the button: 0. Single click: 1.                                                                                                                                                                                          |
| Early release in the tracker works as designed.                                                        | Spike in `/tmp/spike-204-6/run.ts`: a copy of `action-tracker.ts` with `release` added (Decision 1), run with Node 26.                                                                                                                                                     | After `release` the key is idle and a new `begin` runs. A failed `settle` of the released ticket gives `failed` with "No API key" (prefix stripped). A successful `settle` of a released ticket leaves the key idle.                                                                                                                                                                                                                      |
| A rejected composer request still shows in a banner today.                                             | Read `updateSnapshot` in `apps/desktop/src/app/desktop-app-state.ts`.                                                                                                                                                                                                      | True, through the renderer's `lastError`. With the runner a rejected request shows only the inline alert, like every TASK-204.2 action. Main-reported errors still set `lastError`, so the banner still shows them.                                                                                                                                                                                                                       |
| Existing composer tests that look up error text.                                                       | `grep` of `apps/desktop/tests/core` for `getByText(`, `composer-error-banner` and `getByRole("alert")`.                                                                                                                                                                    | Only `composer-draft-sync.spec.ts` lines 461, 527 and 536 use `window.getByText("Add a thread title after /name.")`. With the new alert the text shows twice, so that strict lookup fails. Every other check is scoped to `composer-error-banner` or to another region. See Decision 7.                                                                                                                                                   |
| `App.tsx` has room for new lines.                                                                      | `wc -l` and `eslint.config.mjs`.                                                                                                                                                                                                                                           | 1435 lines, limit 1440. This change adds 3 lines.                                                                                                                                                                                                                                                                                                                                                                                         |

## Goals / Non-Goals

Goals: the behaviour in the specs, with one small generic addition to the helper and no composer-specific code in the helper.

Non-goals: model and thinking selection (TASK-204.8); removing or merging the `lastError` banner (TASK-204.9); the new-thread composer (`new-thread-view.tsx`), which does not use this hook; any change in main, preload or the driver.

## Decisions

### Decision 1: Early release in the helper

`ActionTracker` gets one method:

```ts
/** Ends the ticket's pending state now; a later failed settle still records the failure. */
release(ticket: ActionTicket): void;
```

- `release` does nothing unless the ticket owns its key. Otherwise it clears the indicator timer, removes the ticket and the pending status (the key becomes idle), remembers the ticket id in a `released` set, and notifies.
- `settle` first checks the `released` set. For a released ticket it removes the id. If the result failed and no ticket is pending for the key, it records the failed status and notifies. Otherwise it does nothing.
- `StateActionRequest.run` becomes `run: (release: () => void) => Promise<DesktopAppState>`. The runner passes `() => tracker.release(ticket)`. Existing callers pass `() => ...` and need no change. The runner still applies main's answer and returns the outcome when the promise settles.

Alternatives considered:

- A `pendingUntil(state)` predicate in the runner. The runner has no view of state pushes, so it would need a new subscription. More code, less general.
- A composer-only flag that hides the busy state. It would not free the key, so follow-ups during the turn would be skipped.

### Decision 2: When a send releases

At the start of a send the hook notes whether the target thread is running.

- Thread running (a follow-up or steer): no early release. Main answers quickly (see the table).
- Thread not running (a new turn): inside `run`, the hook stores `{ workspaceId, sessionId, release }` in a ref map keyed by the send key. A `useEffect` on `snapshot` walks the map. For each entry whose thread in `snapshot.workspaces` has `status === "running"`, it deletes the entry and calls `release`. When the send's outcome arrives, the hook deletes the map entry only if it still holds this send's `release`, so it never removes the entry of a newer send.

A send whose thread never shows running (a local slash command, an extension command) stays pending until main answers. That is the rule the user chose.

### Decision 3: Draft handling stays where it is, and skips do nothing

All side effects of a send move inside `run`: `clearComposerDraftForSubmit()`, `annotations.take()`, building the text, and `setSubmittedAttachmentIds`. So a skipped start changes nothing and the new text stays in the composer. The outcome is handled as before:

- `succeeded`, or `failed` with `state` (main answered, also with `actionError`): the old success path. Undo annotations when main handed the text back, set the draft from `state.composerDraft` only when the composer is still empty, clear the submitted attachment ids.
- `failed` without `state` (the request rejected): the old catch path. Put `previousDraft` back when the composer is empty, undo annotations, clear the submitted attachment ids.
- `skipped`: nothing.

This also covers a late failure after an early release: the outcome arrives the same way.

### Decision 4: Keys and labels

Add to `apps/desktop/src/app/actions/action-keys.ts` (all per thread, `w` = workspace id, `s` = session id):

| Action                                         | Key                                                                                                     | Label                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------- |
| Send                                           | `composerSendKey(w, s)` = `composer-send:w:s`                                                           | Sending...             |
| Stop                                           | `composerStopKey(w, s)` = `composer-stop:w:s`                                                           | Stopping...            |
| Pick attachments                               | `composerPickAttachmentsKey(w, s)` = `composer-pick-attachments:w:s`                                    | Adding attachments...  |
| Add attachments (paste, drop, clipboard image) | `composerAddAttachmentsKey(w, s)` = `composer-add-attachments:w:s`, started with `replacePending: true` | Adding attachments...  |
| Remove attachment                              | `composerRemoveAttachmentKey(w, s, attachmentId)`                                                       | Removing attachment... |
| Edit queued message                            | `queuedMessageEditKey(w, s, messageId)`                                                                 | Editing...             |
| Delete queued message                          | `queuedMessageDeleteKey(w, s, messageId)`                                                               | Deleting...            |
| Steer queued message                           | `queuedMessageSteerKey(w, s, messageId)`                                                                | Steering...            |
| Cancel queued edit                             | `queuedEditCancelKey(w, s)`                                                                             | Cancelling edit...     |

Also `queuedMessageActionKeys(w, s, messageId)` returns the edit, delete and steer keys.

Add attachments uses `replacePending: true` because two pastes or drops are two different requests and both must run. The cost: if two adds overlap and the older one fails, its inline error is not shown (the newest owns the key). Main's limit errors still reach the banner.

### Decision 5: Where feedback shows

- Send/Stop button (`composer-panel.tsx`): `aria-busy` is the stop key's pending state when the button is Stop, else the send key's. The button is also disabled when it is Send and the send is pending, or when it is Stop and the stop is pending. An `ActionPendingIndicator` with the send and stop statuses sits in `.composer__actions` just before the button.
- "Attach files" button: `aria-busy` when the pick or add key is pending, disabled when the pick key is pending, and an `ActionPendingIndicator` with the pick and add statuses just before it.
- Attachment chip (`composer-surface.tsx`): its remove button gets `aria-busy` and `disabled` while its remove key is pending, and the chip shows an `ActionPendingIndicator` for it.
- Composer alert area: in `composer-panel.tsx`, directly after `<ComposerSurface />`, a `<div className="composer__action-errors" data-testid="composer-action-errors">` with an `ActionErrorAlert` for the send, stop, pick, add and remove-attachment statuses. The div renders only when at least one of them failed.
- Queued rows (`queued-composer-messages.tsx`): each row gets `aria-busy` when one of its keys is pending, disables the button of a pending action, shows an `ActionPendingIndicator` in `.queued-composer-message__actions`, and renders an `ActionErrorAlert` directly after the row element. The "Editing queued message" bar does the same for the cancel-edit key.
- `ComposerSurface` and `QueuedComposerMessages` get an optional prop `actionTarget?: WorkspaceSessionTarget`. Without it (the new-thread composer) they show no action feedback.

### Decision 6: Stop and double clicks

- Stop and send have separate keys, so a pending send never blocks Stop, and the reverse.
- A new-turn send releases exactly when the thread shows running, which is when the button can first become Stop.
- In `composer-panel.tsx` the button's click handler returns early when the button is Stop and `event.detail > 1`. A single click (`detail` 1) and keyboard activation (`detail` 0) still stop. The spike shows the second click of a double click has `detail` 2 even when the button changed in between.
- The "Stop run" button shown while a task draft is prepared (`stop-while-preparing-task`) uses the same stop key through `stopCurrentRun`, so it is de-duplicated too. It gets no indicator of its own.

### Decision 7: The error text shows twice for main-reported failures

When main reports a send failure, it sets `lastError` (shown in `composer-error-banner`) and `actionError` (shown in the new alert). Both show the same text. TASK-204.9 owns whether the banner stays. Because of this, the three strict `window.getByText("Add a thread title after /name.")` lookups in `composer-draft-sync.spec.ts` (lines 461, 527, 536) would match two elements. The implementer changes only these three lookups to `window.getByTestId("composer-error-banner")` with `toContainText`. What those tests check does not change. This choice is reported to the lead as an open decision.

## Risks / Trade-offs

- [A late failure while a newer send on the same thread is pending is not shown inline.] -> It needs a follow-up sent in the few milliseconds between "running" and pi's auth check failing. The banner still shows it. Accepted.
- [An extension command or a long local command keeps Send pending until main answers.] -> This is the chosen rule. The composer keeps any new text, so nothing is lost.
- [A user who clicks Send and then deliberately clicks Stop within the double-click interval at the same spot gets no stop on that click.] -> They click again. This is the price of never stopping by accident.
- [The release effect runs on every snapshot change.] -> The map holds at most one entry per thread with a new-turn send in flight, usually none. The walk is trivial.
- [`App.tsx` is near its line limit.] -> The change adds exactly 3 lines there (`runStateAction` and `workspaceId` for the hook, `workspaceId` for `ComposerPanel`).

## Migration Plan

None. Renderer-only change. Rollback is a revert.
