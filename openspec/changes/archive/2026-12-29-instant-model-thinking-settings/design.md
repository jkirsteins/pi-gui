## Context

The window shows main's value until main has answered. The model and thinking chips, and every setting that reloads threads, are disabled in that time. The phone shows the value of the thread's summary, and a pick makes the whole composer pending.

On the phone the answer and the state are two messages. Main sends `command_result` at once, but it batches state changes for up to 50 ms (`STATE_PUSH_INTERVAL_MS`). So the answer normally comes first, and the chip can show the old value again.

New client logic must go in `crates/pi-client-core`. `scripts/client-core-ratchet.json` stops decisions and state from growing in the window's TypeScript.

## Spike results (2026-12-28)

Run in a clone at 9a84762a4.

| Question | Result |
| --- | --- |
| Two driver picks without waiting: "slow" (credentials take 300 ms), then "fast" | The session ends on "slow", the older pick |
| Pick "slow", then send without waiting | The message goes to the old model, "fast" |
| Does React draw the end of a held value and the new state in one pass? | Yes. `getNextLanes` in React DOM 19 joins the sync and default lanes (`lanes & 42`), so no frame shows the old value. This was read in the source, not run |
| Do the check commands run? | Yes. One core e2e test, one `check-cargo-test.mjs` test and the `pi-client-wasm` suite passed |

The first two results are why this change also fixes the order of picks and messages. Today the locked chip hides most of this. With instant chips the user would see the new model and get an answer from the old one.

## Goals / Non-Goals

**Goals:** one mechanism for both surfaces; the new value within 150 ms; the newest pick wins; a failure shows the desktop's value and an inline error.

**Non-Goals:** see "Out of scope" in `proposal.md`.

## Decisions

### 1. The core holds picked values in `pending_values.rs`

`crates/pi-client-core/src/pending_values.rs` has `PendingValues<K, I, V>`. It keeps at most one entry per key: `{ id, value, accepted }`.

| Method | Effect |
| --- | --- |
| `start(key, id, value)` | Sets the entry. It replaces an older one |
| `accept(&id)` | Marks the entry as accepted. Does nothing for a replaced id |
| `fail(&id) -> bool` | Drops the entry. Returns false for a replaced id, so its error is not shown |
| `confirm(&key)` | Drops the entry only when it is accepted |
| `confirm_all()` | The same for every key |
| `expire(&id)` | Drops the entry with this id when it is accepted |
| `drop_unanswered() -> Vec<K>` | Drops every entry that is not accepted |
| `shown(&key) -> Option<&V>` | The held value |

Going back needs no stored old value. When the entry is dropped, the surface shows the desktop's current value. This is also right when an older pick succeeded and the newest one failed.

*Alternative: the window's `OptimisticPatch` plus a phone-only overlay.* Rejected. It makes two mechanisms, puts more logic in TypeScript, and cannot cover MCP servers, which are not in `DesktopAppState`. Theme and the other instant preferences keep their patches; moving them is not part of this change.

### 2. The window starts and ends values in the action runner

`DesktopClient` in `crates/pi-client-wasm/src/client.rs` gets a `PendingValues<String, u32, V>`. `V` is a type parameter: `JsValue` in the window, `String` in native tests. `ClientCore` gets four methods:

- `valueStart(key, id, value)`. It ignores an undefined value.
- `valueSettle(key, id, ok, readBack)`. On success it accepts and confirms; on failure it drops. With `readBack` it only accepts, whatever the outcome, and counts one more read-back.
- `valueConfirmAll()`.
- `valueReadBacks()`. The number of read-back settles so far. A mounted MCP section reads its list again when it changes.
- `valueShown(key, live)`. It returns the held value, else `live`.

`StateActionRequest` gets two optional fields, `value` and `readBack`. `createStateActionRunner` calls `valueStart` after `tracker.begin` with the ticket's id. It calls `valueSettle` in the same task as `applyAnswer` and `tracker.settle`. The new file `apps/desktop/src/app/actions/pending-values.ts` wraps these calls with a listener set and exports `useShownValue(key, live)`, built on `useSyncExternalStore`. It has no decisions, so the ratchet does not rise.

Each request in scope sets `value` and `replacePending: true`. Each control reads its value through `useShownValue` and drops its `disabled` for the pending state. `aria-busy`, the indicator and the error alert stay as they are.

| Control | Key | Value |
| --- | --- | --- |
| Model chip | `sessionModelKey` | `{ provider, modelId }` |
| Thinking chip | `sessionThinkingKey` | level |
| Default model, default thinking level | `settingsDefaultModelKey`, `settingsThinkingLevelKey` | `provider:modelId`, level |
| Model scope | `SETTINGS_MODEL_SCOPE_KEY` | mode |
| Enabled models | `settingsModelPatternsKey` | `{ patterns, enabled }` |
| Skill, extension, skill commands, phone access | their existing keys | boolean |
| MCP server, code mode | `mcpToggleKey`, `mcpCodemodeKey` | boolean, with `readBack` |

- **Enabled models.** Each save sends the whole list. The section builds the next list from the shown value, not from main's value, so two quick changes keep both. `enabled` lists the `provider/model` names whose switch is on. The rules for the last model and for a model matched by a glob stay.
- **MCP.** The held value stays until the list is read again after the change ends, whether the change and the read work or fail. The section then calls `valueConfirmAll()`. The section that started a change may be gone by then, so the read follows `valueReadBacks()`, not the section that started it. A failed change still waits for the read, because main can save the file and then fail to reload threads. Only MCP values wait in this way.
- **Session chips.** `App.tsx` passes the shown value to the pickers. The onboarding state keeps main's value.
- **Slash menu.** `slashOptionsDisabled` stays only for sign-in and sign-out.
- **Saved with a warning.** Main can save a change and still report "Some open threads could not reload; they pick up the change when reopened.". Its answer holds the new value, so the control keeps the new value and shows the warning.

### 3. The phone keeps an accepted pick until the state has it

`Model` in `crates/pi-remote-core/src/app.rs` gets a `PendingValues<(String, PickKind), String, String>`. The id is the command id. A pick is no longer in `Model.commands`, so `command_pending` does not count it, and the composer and the queue stay usable. No Swift change is needed, because the chip already draws `composer.model`, `composer.thinkingLevel` and `composer.canPick`.

- `command_result` with `ok` false: `fail`, and show the reason in the composer when `fail` returns true.
- `command_result` with `ok` true: `accept`. When the summary already has the value, `confirm` at once. Else ask the shell for a 2000 ms timer that calls `expire`.
- A state change or snapshot whose summary has the held value: `confirm` that key. A summary with another value does not end the hold, because main sends the answers at once and batches the states, so the state of an older pick can come after the answer to a newer one. A change made elsewhere shows when the 2 second timer ends.
- `session_end()`: `drop_unanswered`. When the open thread is among them, show `NOT_CONFIRMED`.
- A pick that could not be sent is dropped like a failed one.

The timer covers one case. The desktop limits a thinking level to what the model supports. When the limited level equals the current one, no state change comes.

*Alternative: main sends the state before the answer.* Rejected. The phone would depend on the order of two channels, and an older desktop would still flip back.

### 4. Picks and messages of one thread run in order

`SessionSupervisor` in `packages/pi-sdk-driver/src/session-supervisor.ts` gets one promise chain per session key. `setSessionModel` and `setSessionThinkingLevel` join it before their first `await`. A failed pick does not stop the next one. `sendUserMessage` takes the current end of the chain before its first `await`, and waits for it next to `settleReloadsBeforeSend`, inside the `sendsSettling` count. Each send is also tracked until its call settles. A pick waits for the chain and for every send of its session that is tracked when the pick is called. pi reads the session model again for each request (`prepareRequest` in `agent-session.js`), so no earlier point is safe. Sends wait only for picks, not for other sends, so a steer or follow-up during a run is not delayed.

The two session pick handlers in `register-desktop-ipc.ts` use `immediate` instead of `run`. With `run`, a pick can wait behind another window action while a message, which uses `immediate`, goes ahead. Phone picks already skip that queue. The settings handlers keep `run`, which keeps them in order.

When a pick fails after the user sent a message, the message still goes out, with the model the thread has. The chip shows that model and the error. Holding the message back would lose the user's intent to send.

## Risks / Trade-offs

- A pick made while a message's run is going on waits until that run ends. Both pickers are disabled while a thread runs, so this happens only in the short time before the window or the phone knows that the thread runs. A run that waits for a question card holds such a pick until the card is answered.
- A pick made elsewhere while a phone pick is held shows on the phone after up to 2 seconds.

- An extension that keeps a `model_select` hook open delays the next message of that thread until the hook ends.
- After an accepted pick that the desktop limited to the current level, the phone shows the picked level for up to 2 seconds.
- Quick changes to one setting send one request each, and each can reload threads. Main runs them one after another.
- TASK-470.4 changes the model picker at the same time. This change touches only which value the picker gets and when it is disabled.
- `true-send-result` changes `app.rs`, `client.rs` and the driver's send path. Its requirements do not overlap with these.

## Review bar

The checks prove:

- the held value, the newest pick, and going back, in the core on both surfaces;
- the phone composer's values for early answers, refusals, lost connections and the 2 second limit;
- in the real Electron window, the new value within 150 ms of the click with main held, controls that stay enabled, and the inline error;
- the order of picks and messages in the driver.

They leave out, as accepted risks:

- the 150 ms on a real phone. The core gives the new view in the same step as the pick; drawing in SwiftUI is not measured;
- the look and animation of chips and switches;
- the change from `run` to `immediate` for the two pick handlers;
- the phone access switch on Windows and Linux, where it does nothing.

## Size

The change has 14 scenarios. Four are existing scenarios copied unchanged, because their requirement text changes. Ten are new or changed. Keep it as one change: the window and the phone share the mechanism, and the user decided for TASK-473 that no subtask merges with only one surface done. Without decision 4, instant chips would show a model that the message does not use.
