## Why

The phone shows the model and thinking level of an open thread, but the user cannot change them. The desktop composer can. Driving a thread from the phone should not be weaker than driving it from the desktop.

In the phone thread list, a tap on a project's "+" also opens the Run sheet. The Run sheet shows up as soon as the New thread sheet closes. The user hits this every time.

There is no backlog task for this work. The user chose to continue without one.

## What Changes

- Protocol (new version 7):
  - New messages `thread_model_options_request` (a thread) and `thread_model_options` (that thread's models and thinking levels).
  - New thread actions `set_model` (a provider and a model) and `set_thinking_level` (a level), sent in the existing `command` message.
  - Older JSON reads and writes as before.
- Desktop:
  - It answers `thread_model_options_request` with the models and thinking levels the desktop composer picker offers for that thread.
  - It applies `set_model` and `set_thinking_level` through the same store calls as the desktop composer picker.
  - It refuses a pick that the desktop picker would not allow, with a reason, and changes nothing: a model it does not offer, an unknown level, a running thread or a read-only thread.
- Phone core (`crates/pi-remote-core`): the composer of the open thread gets the model list, the thinking levels and whether the user can pick now. A pick sends the command. Below version 7 the core asks nothing and offers no list.
- iOS:
  - The composer's model and thinking chips become pickers when the core offers lists. With an older desktop they stay read-only chips, as today.
  - The project header's buttons get the plain button style, so one tap fires only the button under the finger.
- Demo: the in-core demo answers the new messages, applies picks, and shows the project header's Run button for the "pi-gui" project, so the UI tests can drive both fixes.

Not in this change: the New thread sheet (its pickers and attachments are merged already); the desktop screens; extension flag pickers on the phone; the user's dead "+" on the New thread sheet, which is a stale desktop build and not a code bug.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: version 7 with thread model options and the set model and set thinking level actions.
- `desktop-remote-api`: the desktop sends a thread's model options and applies the phone's picks.
- `remote-client-core`: the composer has the thread's model options, and a pick sends a command.
- `ios-app`: the composer has a model picker and a thinking picker, and the project header buttons fire only on their own tap.

## Impact

- `crates/pi-remote-protocol`: `src/envelope.rs`, `src/lib.rs`, `generated/`, `README.md`, tests `thread_model.rs` (new) and `versions.rs`.
- `crates/pi-remote-core`: `src/app.rs`, `src/view.rs`, `src/effects.rs`, `src/demo.rs`, `src/header.rs`, `src/connection.rs`, test `thread_model.rs` (new), generated Swift types.
- `apps/desktop`: `electron/remote/phone-commands.ts`, `phone-start.ts`, `phone-view.ts`, `electron/ipc/request-validation.ts`, `electron/main.ts`, test `tests/unit/phone-thread-model.spec.ts` (new).
- `apps/ios`: `Pi/Views/ComposerBar.swift`, `Pi/Views/ThreadRowView.swift`, `PiUITests/DemoTests+ThreadModel.swift` (new).
