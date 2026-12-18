## Why

Away from the desk, the user can follow and answer pi-gui threads from the paired iPhone, but cannot begin new work. Work stalls until they are back at the desk. Starting a thread (local or worktree, Spec or Plan) is part of the iOS companion epic's MVP (TASK-360, confirmed decision 6). This change is backlog task TASK-360.11.

The user also asked (2026-12-18) that the phone shows each project's icon, like the desktop sidebar: in the New thread project picker and in the thread list's project headers.

## What Changes

- Protocol (new version 4):
  - A new message `start_thread` carries a command id, the project, the environment (`local` or `worktree`), the kind (`spec` or `plan`) and the first message.
  - `command_result` gets an optional `thread`: the id of the thread a start created.
  - `Project` gets optional fields: `offers_worktree`, `offers_task_kind` and `icon` (the id of the project's stored icon).
  - `ImageSource` gets a `project_icon` variant, so the phone fetches a project's icon through the existing paged image transfer.
- Desktop:
  - The phone projection lists every sidebar project, also projects with no threads. Each project says whether the New thread screen offers a worktree and the Spec / Plan choice for it, and names its icon.
  - A `start_thread` from the phone is checked like a window request. It starts the thread with the same input the desktop New thread screen builds: the project's default model and thinking level, its remembered flags, and the Plan flag when Plan is chosen. The logic that builds this input moves to `apps/desktop/contracts/` so the window and the phone share it.
  - A refused or failed start answers with the desktop's error and creates nothing. A started thread answers with its id. Every desktop window stays where it is: no selection, view or draft changes.
  - The desktop sends a project's icon in pages on request. An SVG icon goes as a PNG.
- Phone core (`crates/pi-remote-core`):
  - The view model gets a New thread part: the projects with what each offers and its icon, whether a start is possible now, a pending flag and the desktop's error.
  - A start sends one `start_thread`, opens the new thread when the desktop answers with its id, and shows the error when the desktop refuses.
  - Project icons load one at a time, page by page, and stay loaded when the user opens or leaves a thread. The thread list's projects carry the same icon key.
- iOS: a New thread sheet on the thread list: project picker with icons (a folder symbol when there is none or it fails), Local / Worktree, Spec / Plan, the first message and Send. The thread list's project headers show the same icon.
- Demo: the in-core demo offers New thread and serves one project icon, so one focused iOS UI test checks the sheet and App Review sees it.

Not in this change: model, thinking and attachment pickers for a new thread; any change to the desktop New thread screen; selecting the new thread in a desktop window; the "Sent from phone" mark on the first message.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: version 4 with `start_thread`, the thread id in `command_result`, project capabilities and icon, and the `project_icon` image source.
- `desktop-remote-api`: every project is projected with its capabilities and icon; phone starts are checked and run through the New thread path; project icons are sent in pages.
- `remote-client-core`: the New thread view model, the start flow, project icon loading and the demo's New thread.
- `ios-app`: the New thread sheet and project icons.

## Impact

- `crates/pi-remote-protocol`: `src/envelope.rs`, `src/lib.rs`, generated TypeScript and Swift, `README.md`, tests.
- `apps/desktop`: `contracts/` (new shared New thread input module), `electron/remote/` (projection, a new start handler, icon pages, phone view routing), `electron/ipc/request-validation.ts`, `electron/workspace/app-store-worktree.ts` and its owner and store wiring, `electron/workspace/workspace-icons/`, the New thread controller in `src/features/threads/`, `electron/main.ts`, unit tests.
- `crates/pi-remote-core`: app, view, images, connection, tests and generated Swift types.
- `apps/ios`: a new New thread sheet and a project icon view.
- Coordination: TASK-360.34 (pull request #192, phone attachments) raises the protocol to version 3. This change takes the next version after the base branch's highest.
