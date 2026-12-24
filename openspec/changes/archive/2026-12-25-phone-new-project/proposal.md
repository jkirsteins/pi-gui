## Why

The user wants to start brand new work from the paired iPhone, away from the desk. Today the phone can only start threads in existing projects (TASK-360.11). The desktop already has a New project form (TASK-347.2) that makes the folder, runs `git init`, adds the project and starts a local bootstrap thread. This change lets the phone use that same desktop path, so phone and desktop never diverge. Backlog task: TASK-347.4 (parent TASK-347). The agreed UX is backlog doc-3, decisions 2, 3 and 4.

## What Changes

- Protocol (new version 11): three new messages.
  - `new_project_options_request`: the phone asks for the suggested base folders.
  - `new_project_options`: the desktop answers with the suggested base folders. The first one is the default. Each folder names up to three projects it holds and how many it holds.
  - `create_project`: the phone sends the base folder, the name and the description. The desktop answers with the existing `command_result`, with the bootstrap thread id on success.
- Desktop:
  - The suggested base folders are the desktop form's default base folder first (the remembered one, else the computed one), then the parent folders of the other projects.
  - A phone `create_project` runs the same `createNewProject` as the desktop form: folder, `git init`, project added, local thread with the description as first message, remembered base folder updated. A refusal answers with the desktop's error text and creates nothing. A repeated command id gets the first answer, like `start_thread`.
- Phone core (`crates/pi-remote-core`):
  - A New project part of the view: whether New project is possible, the suggested folders with a hint and the default marked, pending and the error.
  - New events `OpenNewProject` (asks for the folders) and `CreateProject` (sends the command).
  - A create uses the same pending slot as a thread start: one at a time, sent again with the same id after a connection loss, and the answer opens the thread.
- iOS: a "New project..." row at the end of the New thread sheet's project list (accent color, folder-plus icon). It switches the sheet to the New project form: Location (picked from the suggested folders), Name with a "Creates `<full path>`" line, and "What do you want to build?". The desktop's error shows under the form after Create, and the form keeps its text.

Not in this change: any change to the desktop New project form or its creation logic; any change to the phone New thread flow; a live target check while typing; a typed path; a remote folder browser; New project in the phone demo.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: version 11 with the New project messages.
- `desktop-remote-api`: suggested base folders and the phone create command.
- `remote-client-core`: the New project part, its events and the pending create.
- `ios-app`: the New project row and form in the New thread sheet.

## Impact

- `crates/pi-remote-protocol`: `envelope.rs`, `lib.rs`, generated TypeScript and Swift, `README.md`, tests.
- `crates/pi-remote-core`: `app.rs`, `connection.rs`, `effects.rs`, `view.rs`, tests.
- `apps/desktop/electron/remote/phone-start.ts`, `phone-view.ts`, `apps/desktop/electron/ipc/request-validation.ts`, `apps/desktop/electron/application/app-store.ts`, `apps/desktop/electron/main.ts`, unit tests.
- `apps/ios/Pi/Views/NewThreadSheet.swift`, a new `apps/ios/Pi/Views/NewProjectForm.swift`, `apps/ios/Pi/Theme/Theme.swift`.
