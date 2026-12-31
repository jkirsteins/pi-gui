## Why

The phone can start a thread, but only with text. The thread always starts on the desktop's default model and thinking level, and the user cannot attach images or files. The desktop New thread screen can do all three. Starting a thread from the phone should not be a weaker version of starting one on the desktop.

There is no backlog task for this work. The user chose to continue without one.

## What Changes

- Protocol (new version 6, after version 5 took the project header actions):
  - New messages `new_thread_options_request` (a project) and `new_thread_options` (that project's models, the default model, the thinking levels and the default thinking level).
  - `start_thread` gets the optional fields `model`, `thinking_level` and `attachments`.
  - `upload_start` gets an optional `thread`. An upload with no thread belongs to the start whose id is its `command`.
  - Older JSON reads and writes as before. A version 5 or older phone or desktop works as today.
- Desktop:
  - It answers `new_thread_options_request` with the models the desktop New thread picker offers for that project (available and enabled), in the picker's order, and with the thinking levels of the desktop picker.
  - A `start_thread` may name a model, a thinking level and attachments. The desktop checks them, takes the uploads and builds the start input with `newThreadStartInput`, as the desktop New thread screen does. A start that names nothing still uses the defaults.
  - A start with a model the project does not offer, an unknown thinking level, or an attachment that is missing is refused with a reason, starts nothing and drops the start's uploads.
  - The model list, the thinking levels and the picker flags move to `apps/desktop/contracts/`, so the window and the phone share them.
- Phone core (`crates/pi-remote-core`): the New thread part gets the chosen project's models and thinking levels, its own attachments and the upload progress. A start uploads its attachments first, then sends `start_thread` with the picks and the upload ids.
- iOS: the New thread sheet gets an attach button with the composer's attach menu and attachment chips, a model picker and a thinking picker.
- Demo: the in-core demo offers two models and the thinking levels, and a demo start records the picked model and level on the new thread.

Not in this change: extension flag pickers on the phone; changing the model or thinking level of an existing phone thread (both stay as they are); any change to the desktop New thread screen; removing a phone file when the start fails after the upload was taken.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: version 6 with New thread options, start picks and start uploads.
- `desktop-remote-api`: the desktop sends New thread options and starts a phone thread with its attachments, model and thinking level.
- `remote-client-core`: the New thread part has options, attachments and an upload, and a start sends them.
- `ios-app`: the New thread sheet has attachments, a model picker and a thinking picker.

## Impact

- `crates/pi-remote-protocol`: `src/envelope.rs`, `src/lib.rs`, `generated/`, `README.md`, tests `new_thread.rs` and `versions.rs`.
- `crates/pi-remote-core`: `src/app.rs`, `src/uploads.rs`, `src/view.rs`, `src/effects.rs`, `src/demo.rs`, `src/connection.rs`, tests `new_thread.rs`, generated Swift types.
- `apps/desktop`: `electron/remote/phone-start.ts`, `phone-uploads.ts`, `phone-view.ts`, `electron/ipc/request-validation.ts`, new `contracts/model-options.ts`, `contracts/new-thread.ts`, renderer importers of the moved code, tests `tests/unit/phone-start.spec.ts`.
- `apps/ios`: `Pi/Views/NewThreadSheet.swift`, `Pi/Shell/CoreShell.swift`, `PiUITests/DemoTests+NewThread.swift`.
