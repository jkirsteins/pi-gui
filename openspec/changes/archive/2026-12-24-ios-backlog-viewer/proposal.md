## Why

The iOS companion app shows a thread's backlog task ID, but nothing more. To read what a task asks for, the user has to go to the Mac. The desktop has a read-only Backlog viewer. The phone should have the same viewer.

There is no backlog task for this work. The user chose to continue without one.

## What Changes

- Protocol (new version 10):
  - `backlog_projects_request` and `backlog_projects`: the projects that have a backlog.
  - `backlog_watch`: the phone watches one project's backlog. The desktop answers with `backlog_list` pages, and again after every change to the backlog files. A watch with no project stops.
  - `backlog_task_request` and `backlog_task_detail`: the text of one task.
  - Older JSON reads and writes as before.
- Desktop:
  - It answers the new messages through the existing backlog service (`BacklogOwner`), the same one the desktop Backlog view uses.
  - It moves `backlog-view-model.ts` from `src/features/backlog/` to `contracts/`, with the filter choice helpers of `backlog-view.tsx`, so main can use the desktop's manual order and the parity test can use the filter choices. The desktop Backlog view does not change.
- Phone core (`crates/pi-remote-core`):
  - A backlog screen: the project picker, search, the five sorts, the six groupings, every desktop filter (type with epic, priority, label, milestone, ready/blocked) with its chips and "Clear all", and the "show done" toggle. The core ports the desktop's view logic to Rust. A shared fixture proves both give the same lists.
  - A task detail: every section the desktop shows, as markdown blocks.
  - The open list and detail refresh by themselves after each change on the Mac.
  - Below version 10 the core offers no backlog.
- iOS:
  - A Backlog button on the thread list opens the backlog sheet: the list, then a task's detail.
  - The task ID on a thread row becomes a button that opens that task.
- iOS composer: the model and thinking menus get a 44-point tap frame, so `LayoutTests/testControlsAreBigEnoughToTap` passes again. Their drawn chips do not change. The user asked to fix this here.
- Demo: the in-core demo has a small backlog for the "pi-gui" project, so UI tests can drive the screens.

Not in this change: creating or editing tasks from the phone; any change to the desktop Backlog view (two of its files only move); the board layout; the threads section and the thread buttons of the desktop detail; remembering the phone's sort and filter choices across app launches.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `remote-protocol`: version 10 with the backlog messages.
- `desktop-remote-api`: the desktop serves the backlog projects, a watched task list and a task's text to the phone.
- `remote-client-core`: the backlog screen and the task detail, with the desktop's sorts, groupings and filters.
- `ios-app`: the backlog sheet, the task detail screen, and the task ID button on thread rows.

## Impact

- `crates/pi-remote-protocol`: `src/envelope.rs`, `src/lib.rs`, `generated/`, `README.md`, tests `backlog.rs` (new), `versions.rs`, `generated.rs`, `readme.rs`.
- `crates/pi-remote-core`: `src/backlog.rs` (new), `src/backlog_view.rs` (new), `src/markdown.rs`, `src/view.rs`, `src/effects.rs`, `src/app.rs`, `src/connection.rs`, `src/demo.rs`, `src/lib.rs`, tests `backlog.rs` (new) and `fixtures/backlog-view.json` (new), generated Swift types.
- `apps/desktop`: `contracts/backlog-view-model.ts` (moved), `electron/remote/phone-backlog.ts` (new), `electron/remote/phone-view.ts`, `electron/main.ts`, the importers of the moved file, tests `tests/unit/phone-backlog.spec.ts` (new), `tests/unit/backlog-phone-parity.spec.ts` (new), `tests/unit/phone-fake-host.ts`.
- `apps/ios`: `Pi/Views/BacklogSheet.swift` (new), `Pi/Views/BacklogDetailScreen.swift` (new), `Pi/Views/ThreadListView.swift`, `Pi/Views/ThreadRowView.swift`, `Pi/Views/ComposerBar.swift`, `PiUITests/DemoTests+Backlog.swift` (new).
