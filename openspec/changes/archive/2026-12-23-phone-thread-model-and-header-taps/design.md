## Context

The phone composer shows the open thread's model and thinking level as two read-only chips (`apps/ios/Pi/Views/ComposerBar.swift`, `composer-model` and `composer-thinking`). They come from `ThreadSummary.model` (`provider:model`) and `ThreadSummary.thinking_level`, which the desktop already sends (`phone-projection.ts`).

The desktop composer picker (`apps/desktop/src/features/conversation/model-selector.tsx`, drawn by `composer-panel.tsx`):

- lists `buildModelOptions(runtime)`, a map over `pickerModels(runtime)` (`apps/desktop/contracts/model-options.ts`), and the five `THINKING_OPTIONS`;
- uses `runtime = getEffectiveModelRuntime(state, selectedWorkspace)`: the runtime of the thread's own workspace (`App.tsx`), not of the root project;
- shows the model as `provider:modelId`;
- is disabled when the thread is read-only (`composer-panel.tsx`, the read-only box passes `disabled`), when the thread is running (`disabled={selectedSession.status === "running"}`), and while its own change is pending (`modelBusy`, `thinkingBusy`);
- applies a pick with `setSessionModel(workspaceId, sessionId, provider, modelId)` and `setSessionThinkingLevel(...)` (`use-app-actions.ts`). Main runs `AppStore.setSessionModel(target, provider, modelId)` and `AppStore.setSessionThinkingLevel(sessionRef, level)` (`electron/application/app-store.ts`).

The brief said the desktop disables the picker only while a change is pending. The code also disables it while the thread runs and on read-only threads. This change mirrors the code.

The phone talks to a thread with `command` messages (`ThreadAction`), checked by `handlePhoneCommand` (`electron/remote/phone-commands.ts`). Version 6 (`NEW_THREAD_OPTIONS_SINCE_VERSION`) added the New thread options, which list models per project. No open pull request on `jk` takes version 7 (checked on 2026-12-23: `origin/jk` has `max: 6`, and no open pull request changes `SUPPORTED_VERSIONS`).

The header bug: `ProjectHeaderView` (`apps/ios/Pi/Views/ThreadRowView.swift`) is one `List` row. Its fold button has `.buttonStyle(.plain)`. The Run (play) and New thread (+) buttons do not. In a `List` row, buttons with the default style act as one row action, so a tap on "+" also fires Run. Run sets the core's `run_menu`, and its sheet shows once the New thread sheet closes. The spike below confirms this.

## Goals / Non-Goals

**Goals:** the confirmed understanding: model and thinking pickers in the phone composer of an open thread, with the desktop composer's lists and rules, hidden with an older desktop; and "+" and play each opening only their own sheet.

**Non-Goals:**

- The New thread sheet, its pickers and attachments.
- Any desktop screen.
- Extension flag pickers on the phone.
- A list that refreshes while the thread stays open. The desktop checks every pick and refuses a stale one.
- Per-model thinking levels. The desktop shows the same five levels for every model.
- A filter field in the phone model menu.
- A pending spinner per picker. The phone composer shows one pending state for any command, as today.
- Real script runs in the demo. The demo Run sheet shows an error line.

## Decisions

### 1. Protocol version 7

`crates/pi-remote-protocol/src/lib.rs`: `SUPPORTED_VERSIONS` becomes `{ min: 1, max: 7 }`. Add after `NEW_THREAD_OPTIONS_SINCE_VERSION`:

```rust
/// The first protocol version that has thread model options and the set model and set thinking level actions.
pub const THREAD_MODEL_SINCE_VERSION: u16 = 7;
```

`src/envelope.rs`, new `Message` variants after `NewThreadOptions`:

```rust
/// Asks for the model options of a thread. Needs protocol version 7.
ThreadModelOptionsRequest {
    /// The thread id.
    thread: String,
},
/// The models and thinking levels the desktop composer picker offers for a thread. Needs protocol version 7.
ThreadModelOptions {
    /// The thread id.
    thread: String,
    /// The models the picker offers, in order.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    models: Vec<ModelChoice>,
    /// The thinking levels the picker offers, in order.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    thinking_levels: Vec<String>,
},
```

New `ThreadAction` variants after `Dismiss`:

```rust
/// Change the thread's model. Needs protocol version 7.
SetModel {
    /// The provider id.
    provider: String,
    /// The model id.
    model: String,
},
/// Change the thread's thinking level. Needs protocol version 7.
SetThinkingLevel {
    /// The thinking level.
    level: String,
},
```

The five documented JSON strings, in this order:

```json
{"type":"thread_model_options_request","content":{"thread":"t1"}}
{"type":"thread_model_options","content":{"thread":"t1","models":[{"provider":"anthropic","model":"claude-x","label":"Claude X"}],"thinking_levels":["low","high"]}}
{"type":"thread_model_options","content":{"thread":"t1"}}
{"type":"command","content":{"id":"c1","thread":"t1","action":{"type":"set_model","content":{"provider":"anthropic","model":"claude-x"}}}}
{"type":"command","content":{"id":"c2","thread":"t1","action":{"type":"set_thinking_level","content":{"level":"high"}}}}
```

The test `thread_model_options_and_picks_have_the_documented_json` goes in the new file `crates/pi-remote-protocol/tests/thread_model.rs`, with a `round_trip` helper like `tests/new_thread.rs`. Update `tests/versions.rs` to the modified scenario. Regenerate with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. Add the two new message names and the two action names to `README.md`, and the message names to the list the `readme` test checks.

Compatibility: a version 6 or older phone never sends the new messages or actions. A version 7 phone sends them only on a version 7 session. A version 6 or older desktop never gets them.

### 2. The desktop options answer

New function in `apps/desktop/electron/remote/phone-start.ts`, next to `newThreadOptionsMessage` (it has every import already; `phone-commands.ts` cannot import `MODEL_LABEL_MAX_CHARS` from `phone-start.ts` without an import cycle):

```ts
export function threadModelOptionsMessage(raw: unknown, state: DesktopAppState): Message | undefined;
```

- `thread` must be a non-empty string, and `findSessionByKey(state, thread)` (`phone-projection.ts`) must find it, else `undefined`.
- `workspace = state.workspaces.find((entry) => entry.id === found.ref.workspaceId)`, `runtime = getEffectiveModelRuntime(state, workspace)`.
- `models`: `pickerModels(runtime)` as `{ provider: providerId, model: modelId, label: cutChars(label, MODEL_LABEL_MAX_CHARS) }`.
- `thinking_levels`: `THINKING_OPTIONS.map((option) => option.value)`.
- Leave out `models` when it is empty. While `messageBytes(message) > MAX_PLAINTEXT_BYTES`, drop the last model.

`PhoneView.receive` (`phone-view.ts`) gets `case "thread_model_options_request"`: it sends the result of `threadModelOptionsMessage(message.content, this.host.snapshot())` when there is one.

### 3. The desktop applies a pick

`request-validation.ts`, `expectPhoneCommand` gets two cases:

- `"set_model"`: `{ ...base, action: { type: "set_model", content: { provider: expectNonEmptyString(content.provider, "provider"), model: expectNonEmptyString(content.model, "model") } } }`.
- `"set_thinking_level"`: `{ ...base, action: { type: "set_thinking_level", content: { level: expectNonEmptyString(content.level, "level") } } }`.

Read `content` the way the `"dismiss"` case does.

`PhoneCommandHost` (`phone-commands.ts`) gets:

```ts
setModel(sessionRef: SessionRef, provider: string, modelId: string): Promise<unknown>;
setThinkingLevel(sessionRef: SessionRef, level: string): Promise<unknown>;
```

`handlePhoneCommand`: the existing checks run first (starting thread, unknown thread, archived, stop, card answers, then `readOnlyEntryOf`, which answers "This thread is read-only."). Right after the read-only check, before the text actions, add:

```ts
if (action.type === "set_model" || action.type === "set_thinking_level") {
  if (found.session.status === "running") return commandResult(id, "The thread is running.");
  const state = host.snapshot();
  const workspace = state.workspaces.find((entry) => entry.id === found.ref.workspaceId);
  const change =
    action.type === "set_model"
      ? pickerModels(getEffectiveModelRuntime(state, workspace)).some(
          (m) => m.providerId === action.content.provider && m.modelId === action.content.model,
        )
        ? () => host.setModel(found.ref, action.content.provider, action.content.model)
        : undefined
      : THINKING_OPTIONS.some((option) => option.value === action.content.level)
        ? () => host.setThinkingLevel(found.ref, action.content.level)
        : undefined;
  if (!change)
    return commandResult(
      id,
      action.type === "set_model" ? "This model is not enabled on the desktop." : "Unknown thinking level.",
    );
  return change().then(
    () => commandResult(id),
    (error: unknown) => commandResult(id, error instanceof Error ? error.message : "The change failed."),
  );
}
```

`main.ts`, in `commands`:

```ts
setModel: (sessionRef, provider, modelId) => store.setSessionModel(sessionRef, provider, modelId),
setThinkingLevel: (sessionRef, level) =>
  store.setSessionThinkingLevel(
    sessionRef,
    level as NonNullable<RuntimeSettingsSnapshot["defaultThinkingLevel"]>,
  ),
```

The handler checked `level` against `THINKING_OPTIONS`, so the cast holds. `apps/desktop/tests/unit/phone-fake-host.ts` gets the two methods; each records `{ ref, provider, modelId }` or `{ ref, level }` in a list the tests read, and resolves.

The new tests go in `apps/desktop/tests/unit/phone-thread-model.spec.ts`. Build the runtime fixture like `phone-start.spec.ts` (`model(...)`, `stateOf(...)`), and the worker thread like "a phone message to a read-only thread is refused" in `phone-commands.spec.ts`.

### 4. Phone core

`view.rs`:

```rust
/// A model the composer picker offers.
pub struct ModelOptionView { pub provider: String, pub model: String, pub label: String }
```

with the derives of `ComposerAttachmentView`. `ComposerView` gets:

- `models: Vec<ModelOptionView>`: the stored options of the open thread, when `offers_thread_model()`; else empty.
- `thinking_levels: Vec<String>`: the same way.
- `can_pick: bool`: see below.

`effects.rs`, new events after `Stop`:

- `PickThreadModel { provider: String, model: String }`: the user picked a model in the open thread's composer.
- `PickThreadThinking { level: String }`: the user picked a thinking level there.

`app.rs`, `Model` gets `thread_model_options: Option<ThreadModelOptions>` with `pub(crate) struct ThreadModelOptions { thread: String, models: Vec<ModelChoice>, thinking_levels: Vec<String> }`, and `thread_model_options_asked: Option<String>`.

- `fn offers_thread_model(&self) -> bool`: `self.demo.is_some() || (self.state == ConnectionView::Online && !self.stale() && self.session_version() >= Some(THREAD_MODEL_SINCE_VERSION))`.
- `fn ask_thread_model_options(&mut self) -> Cmd`: with an open thread, `offers_thread_model()`, no stored options for that thread and `thread_model_options_asked` empty, it sets `thread_model_options_asked` to the thread and transmits `ThreadModelOptionsRequest { thread }`. Else it does nothing.
- `open_thread`: clear `thread_model_options` and `thread_model_options_asked` before the subscribe, and chain `ask_thread_model_options()` after it. Closing the thread clears both too.
- Call `ask_thread_model_options()` wherever the core calls `ask_new_thread_options()` after a snapshot.
- Wherever the connection loss path resets `new_thread_options_asked`, also set `thread_model_options` and `thread_model_options_asked` to `None`.
- `Message::ThreadModelOptions { thread, models, thinking_levels }` is stored only when `thread` is the open thread; then `thread_model_options_asked` becomes `None`. An answer for another thread is ignored.
- `fn can_pick(&self) -> bool`: true when `offers_thread_model()`, options are stored for the open thread, the open summary has no `task_lead` and no `workflow_thread` and `workflow_archived` is false, its status is not `Running`, the view is not stale, and the composer is not pending (no entry of `commands` has `open` equal to the open thread, and `uploads.sending_from(Some(open))` is false).
- `PickThreadModel` and `PickThreadThinking`: when `can_pick()` is false, do nothing. Else `self.send_command(open, None, ThreadAction::SetModel { provider, model })` or `ThreadAction::SetThinkingLevel { level }`. The result path is the existing one: a refusal sets `composer_error`.

Demo (`demo.rs`):

- Move the two `ModelChoice` values and the five levels of `new_thread_options` into `fn demo_models() -> Vec<ModelChoice>` and `fn demo_levels() -> Vec<String>`, and use them in both answers.
- `Message::ThreadModelOptionsRequest { thread }`: for a demo thread, answer `ThreadModelOptions { thread, models: demo_models(), thinking_levels: demo_levels() }`. Else answer nothing.
- In `command`, handle `SetModel` and `SetThinkingLevel` before the transcript `match`, after the thread is found. A running thread is refused with "The thread is running.". A model not in `demo_models()` is refused with "This model is not enabled on the desktop.", a level not in `demo_levels()` with "Unknown thinking level.". Else set `summary.model` to `<provider>:<model>` or `summary.thinking_level` to the level, and answer `ok` true and the same summary `StateChange` the demo sends when a Send changes a thread's status.

`CoreShell.swift` needs nothing beyond the regenerated event cases. Regenerate the core's Swift types the way `crates/pi-remote-core/tests/typegen.rs` says.

The core tests go in the new file `crates/pi-remote-core/tests/thread_model.rs`, on the helpers of `tests/common` that `tests/new_thread.rs` uses (pairing with a version, a fake desktop, reconnecting with another max version).

### 5. iOS composer

`ComposerBar.swift`, `bottomRow`:

- When `composer.models` is not empty: a `Menu` with one `Button(model.label)` per model, which sends `.pickThreadModel(provider: model.provider, model: model.model)`. Its label is `chip(composer.model ?? "Choose model", ...)`. It has `.disabled(!composer.canPick)` and `.accessibilityIdentifier("composer-model")`. When `composer.models` is empty: the chip as today.
- When `composer.thinkingLevels` is not empty: a `Menu` with one `Button(level)` per level, which sends `.pickThreadThinking(level: level)`. Its label is `chip(composer.thinkingLevel ?? "Thinking", ...)`. It has `.disabled(!composer.canPick)` and `.accessibilityIdentifier("composer-thinking")`. When empty: the chip as today.
- Change `chip(_:id:)` so the identifier is set only on the read-only chip, not on the chip inside a `Menu` label, so each identifier names one element.

The labels stay `provider:model` and the level, like the desktop badge. `testNewThreadAttachmentsModelAndThinking` reads `composer-model` as "claude-bridge:claude-sonnet-5-5"; that still holds.

The UI test `testComposerPicksModelAndThinking` goes in the new file `apps/ios/PiUITests/DemoTests+ThreadModel.swift`. It opens `demo-1` with `openThread`, checks the labels and `isEnabled == false` while `app.buttons["Stop"]` exists, waits up to 60 seconds for `app.buttons["Send"]` like `testOpenThreadStreamsAndLoadsOlder`, then waits for `isEnabled` on both menus and picks with `app.buttons["Claude Sonnet 5.5"]` and `app.buttons["high"]`, and reads the labels with `waitForLabel`.

### 6. Header buttons and the demo Run button

`ThreadRowView.swift`, `ProjectHeaderView.controls`: add `.buttonStyle(.plain)` to the Run button and the New thread button, as the fold button has. Keep `.minTouchTarget()`, labels and identifiers. Add `.foregroundStyle(Theme.Palette.accent)` to both images, so they keep the tint the default style gave them. The `Menu` ("More") needs no change (see the spike). Thread rows already use `.buttonStyle(.plain)` and have one button each.

Demo, so a UI test can reach the Run button:

- `header.rs`, `can_header`: `self.demo.is_some() || (<today's condition>)`.
- `demo.rs`: the "pi-gui" demo project gets `offers_run: true`. The "website" project stays `false`.
- `Message::ScriptsRequest { project }` for a demo project: answer `Message::Scripts(ScriptList { project, folder: String::new(), branch: None, groups: Vec::new(), error: Some("The demo has no scripts.".into()) })`.
- `Message::ProjectCommand { id, .. }`: answer `CommandResult { id, ok: false, error: Some("The demo cannot change projects.".into()), thread: None, run: None }`.

The UI test `testProjectHeaderButtonsFireAlone` goes in `apps/ios/PiUITests/DemoTests+ThreadModel.swift` too. It waits with `waitForExistence` for each sheet and `waitForNonExistence` for each close, and checks the "does not show" steps with `XCTAssertFalse(element.waitForExistence(timeout: 3))`.

## Spikes and checks

- Desktop picker rules (read): `composer-panel.tsx` passes `disabled` to the read-only `ModelSelector`, and `disabled={selectedSession.status === "running"}` with `modelBusy` and `thinkingBusy` to the normal one. So the phone mirrors running, read-only and pending.
- Picker runtime (read): `App.tsx` builds the composer picker from `getEffectiveModelRuntime(snapshot, selectedWorkspace)`, the thread's own workspace. The New thread options use the root folder. So the thread options need their own message keyed by thread (decision 1), not `new_thread_options_request`.
- Store calls (read): `AppStore.setSessionModel(target, provider, modelId)` and `AppStore.setSessionThinkingLevel(sessionRef, level)` take a `{ workspaceId, sessionId }` ref, the same shape `findSessionByKey` gives.
- The phone shows no composer on a read-only thread (`ThreadScreen.swift` draws `ReadOnlyBox` instead), so read-only only matters as a desktop refusal and in `can_pick`.
- Demo header (read): `can_header` needs `peer_version >= 5`, which the demo never has, and both demo projects have `offers_run: false`. So today no UI test can reach the Run button; decision 6 adds it to the demo.
- Version 7 is free (read, 2026-12-23): `origin/jk` has `max: 6`; `gh pr diff 221` (the only open phone pull request) does not touch `SUPPORTED_VERSIONS`.
- Header tap spike (ran, 2026-12-23): in a throwaway copy (`git archive HEAD` into `/tmp/spike-header`) I made `can_header` true in the demo and gave the "pi-gui" demo project `offers_run: true`. A UI test tapped `project-new-thread-demo-pi-gui`, then `new-thread-cancel`, and checked that `run-menu-close` does not show within 3 seconds. Run with `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testHeaderSpike`: it failed at that step ("Run sheet opened after New thread sheet closed"). So the cause is confirmed: one tap on "+" also fires Run. Then I added `.buttonStyle(.plain)` and the accent tint to the Run and New thread buttons, and extended the test: play opens only the Run sheet, closing it opens nothing, and the More menu opens its "Edit name" item and no sheet. That run passed in 33 seconds. The demo Run sheet showed with its loading state, since the spike demo did not answer `scripts_request`.

## Review bar

The checks prove:

- The protocol JSON of the new messages and actions, and the version numbers.
- The desktop options answer for a thread: the models and levels match the desktop picker functions for the thread's workspace, the size cap, and no answer for a bad request.
- The desktop pick: the store calls for a good pick, and each refusal with its text and no store call.
- The core: the options request per open thread, the ignored answer for another thread, nothing below version 7, the pick commands, and `can_pick` while pending, after a refusal and while running.
- The iOS composer: both pickers in the demo, disabled while running, and that a pick reaches the demo thread.
- The iOS header: "+" opens only the New thread sheet, play opens only the Run sheet, and closing either opens nothing.

They leave out (accepted risk):

- A real phone-to-desktop run over the relay, and a real pi session changing its model. The desktop unit test checks the store calls, which are the ones the desktop picker uses.
- That the iOS pickers are hidden with an older desktop. The core test checks that the lists are empty below version 7; the view draws a menu only for a non-empty list.
- Layout and look of the pickers and header buttons.
- The demo's Run sheet error line and the demo's refusal of header menu actions.
