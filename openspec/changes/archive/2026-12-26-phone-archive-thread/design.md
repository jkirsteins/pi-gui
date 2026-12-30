## Context

The phone's thread list is `ThreadListView` (`apps/ios/Pi/Views/ThreadListView.swift`). It is a SwiftUI `List` that draws one `ThreadRowView` per `ThreadRow` of the core's `ProjectView`. The same view already draws the core's `confirm` as a `confirmationDialog`. Today only the project header's Remove and Remove worktree use it (`crates/pi-remote-core/src/header.rs`, struct `Confirm`, events `ConfirmProjectAction` and `CancelProjectAction` in `app.rs`).

Thread commands go in `Message::Command { id, thread, action: ThreadAction }` and come back as `command_result`. The desktop checks them in `handlePhoneCommand` (`apps/desktop/electron/remote/phone-commands.ts`). It already answers "Unknown thread" for an unknown thread and "The thread is archived" for an archived one.

The sidebar's Archive is the store action `archiveSession` (`apps/desktop/electron/workspace/app-store-workspace.ts`). It stops each thread, archives the thread with every thread it started and its workflow tree, retires owned worktrees and deletes scheduled tasks. The renderer calls it through IPC inside the window's action. The orchestration `archiveTask` path in `main.ts` runs it with `withActionErrorScope(() => windowOwner.runStateAction(windowOwner.windowShowingSession(ref) ?? windowOwner.active(), ...))`.

The desktop's "not done" rule is `isFinishedStage` (`apps/desktop/contracts/stage-title.ts`): stage Done, Merged or Closed. The projection sends each thread's stage, split off the title with `splitStageTitle`, so the phone's `title` is what the row shows. The core maps the stage to `StageToneView::Done`, `Merged` or `Closed` in `stage_badge` (`crates/pi-remote-core/src/mirror.rs`). That mapping is the same finished set, so the phone uses it and does not copy the rule.

## Goals / Non-Goals

Goals (user decisions from discuss):

- Archive a thread row from the phone with a trailing swipe action "Archive" (a full swipe archives too) and with a long press context menu item "Archive".
- Ask first only when the thread is not finished, with `Archive "<title>"? It is not done.` Reuse the phone's existing confirmation, generalised.
- Archive from the phone does exactly what the sidebar's Archive does. The row leaves the phone's list and the desktop's sidebar.
- An unknown or already archived thread gets a clear error.

Non-Goals:

- Restore on the phone.
- Any change to the desktop sidebar's archive.
- Nesting child threads on the phone (TASK-360.42).
- A pending mark on the row while its archive waits. The row only stops offering Archive.
- Refusing sub-threads. The phone lists only top-level threads, and the sidebar can archive any row too.

## Decisions

### 1. Protocol version 9 and the `archive` action

An older desktop drops the session on a frame it cannot decode (spike S2). So the phone sends `archive` only to a desktop of version 9 or higher.

`crates/pi-remote-protocol/src/lib.rs`:

- `SUPPORTED_VERSIONS` becomes `{ min: 1, max: 9 }`.
- New `pub const ARCHIVE_SINCE_VERSION: u16 = 9;` with the doc comment "The first protocol version that has the `archive` thread action."

`crates/pi-remote-protocol/src/envelope.rs`, `ThreadAction` gets a unit variant after `Dismiss`:

```rust
/// Archive the thread and the threads it started, like the sidebar's Archive. Needs protocol version 9.
Archive,
```

JSON (spike S1):

```json
{"type":"command","content":{"id":"c1","thread":"t","action":{"type":"archive"}}}
```

Regenerate the TypeScript and Swift files. In `README.md`, add "Version 9 adds the `archive` thread action." after the version 8 sentence, and keep the version range sentence the README test reads in step with `SUPPORTED_VERSIONS`.

Version 9 is the next free number on `jk`: pull requests #228 (`THREAD_MODEL_SINCE_VERSION` 7) and #225 (`START_RETRY_SINCE_VERSION` 8) merged first, so `jk` has max 8. The design first used 7; the lead records the move to 9 with `amend_contract`.

Tests whose numbers follow the supported range move up by one: `ending_answers_stop_retrying` (`crates/pi-remote-core/tests/pairing.rs`, the incompatible desktop becomes 10 to 10 and the phone 1 to 9) and the texts in `crates/pi-remote-core/tests/screen.rs` that name the phone's range and the incompatible desktop's range ("1 to 9", "10 to 10"). Their scenario texts do not name these numbers.

### 2. Desktop: the phone archive command

`apps/desktop/electron/ipc/request-validation.ts`, `expectPhoneCommand`: new `case "archive": return { ...base, action: { type: "archive" } };`, and add `{ type: "archive" }` to the `PhoneCommandInput` action type.

`apps/desktop/electron/remote/phone-commands.ts`:

- `PhoneCommandHost` gets:

  ```ts
  /** Archives a thread like the sidebar's Archive, in the window action queue, inside an action error scope. */
  archive(sessionRef: SessionRef): Promise<DesktopAppState>;
  ```

- In `handlePhoneCommand`, after the existing "The thread is archived" check and before the `stop` branch:

  ```ts
  if (action.type === "archive") {
    return host.archive(found.ref).then(
      (state) => commandResult(id, state.actionError),
      (error: unknown) => {
        console.error("[phone] archive failed", error);
        return commandResult(id, error instanceof Error ? error.message : "The archive failed.");
      },
    );
  }
  ```

  The answer waits for the archive, so a store error reaches the phone. The existing checks stay first, so a thread still being set up, an unknown thread and an archived thread get their existing errors.

`apps/desktop/electron/main.ts`, in the phone view host's `commands`:

```ts
archive: (sessionRef) =>
  withActionErrorScope(() =>
    windowOwner.runStateAction(windowOwner.windowShowingSession(sessionRef), () =>
      store.archiveSession(sessionRef),
    ),
  ),
```

A window that shows the thread moves off it, as after a sidebar archive. With no such window, no window's view changes (`runStateAction` with `null`). The projection already leaves archived threads out, so the phone gets a `state_change` whose `removed_threads` holds the archived threads.

Phone commands that arrive while `heldPhoneMessages` is set are held by message type `command`. Archive is a `command`, so it is held the same way.

### 3. Core: one confirmation for header actions and archives

`crates/pi-remote-core/src/header.rs`:

```rust
pub(crate) enum ConfirmKind {
    Project { project: String, action: HeaderAction },
    Archive { thread: String },
}
pub(crate) struct Confirm {
    pub kind: ConfirmKind,
    pub title: String,
    pub button: String,
}
```

- `header_action` builds `ConfirmKind::Project`. Its titles and buttons do not change.
- `confirm_project_action` becomes `confirm_action`. It takes the confirm. For `Project` it sends the header action as today. For `Archive` it calls `send_archive(thread)` (decision 4).
- `ConfirmView` loses its `project` field (no view reads it). It keeps `title` and `button`.
- `crates/pi-remote-core/src/effects.rs`: rename `Event::ConfirmProjectAction` to `Event::ConfirmAction` and `Event::CancelProjectAction` to `Event::CancelConfirm`. Doc comments stay. `app.rs` routes them. Update `crates/pi-remote-core/tests/project_header.rs` and `ThreadListView.swift` to the new names.

### 4. Core: archive from the list

New module `crates/pi-remote-core/src/archive.rs`.

```rust
/// An archive sent and not answered yet.
pub(crate) struct PendingArchive { pub id: String, pub thread: String, pub project: String }
```

`Model` gets `archiving: Vec<PendingArchive>`.

`Model::can_archive(&self) -> bool`: `self.state == ConnectionView::Demo`, or `self.state == ConnectionView::Online && !self.stale() && self.peer_version >= Some(ARCHIVE_SINCE_VERSION)`.

`ThreadRow` (`view.rs`) gets `pub can_archive: bool`, doc "Whether the row offers Archive now." `mirror.rs` sets it false. `project_views` in `header.rs` sets it on each row to `can_archive() && !archiving.iter().any(|a| a.thread == row.id)`. A folded project has no rows, so nothing changes there.

New event in `effects.rs`, next to the header events:

```rust
/// The user asked to archive a thread from the list.
ArchiveThread {
    /// The thread id.
    thread: String,
},
```

`Model::archive_thread(&mut self, thread: &str) -> Cmd`:

1. Find the row with this id in `project_views()`. None, or `can_archive` false: do nothing.
2. When the row's `stage` tone is `Done`, `Merged` or `Closed`: `send_archive(thread)`.
3. Else set `header.confirm` to `ConfirmKind::Archive { thread }` with title `format!("Archive \"{}\"? It is not done.", row.title)` and button "Archive". Send nothing.

`Model::send_archive(&mut self, thread: &str) -> Cmd`: check again that the row exists and `can_archive` holds for it (the state may have changed while the dialog was open); else do nothing. Take the next `c<n>` id from `command_counter` like other commands. `transmit(Message::Command { id, thread, action: ThreadAction::Archive })`. On a transmit error do nothing. On success raise `command_counter`, remove `header.errors[project]`, push `PendingArchive { id, thread, project }` and return the send. `project` is the row's project id.

Answers, in `handle_message` for `Message::CommandResult`, right after `on_project_result`: `on_archive_result(&id, ok, error)` returns `None` when the id is not a pending archive. Else it removes the pending archive. `ok` false sets `header.errors[project]` to the error, or "The desktop refused the command." when there is none. `ok` true does nothing more; the row leaves when the desktop's `state_change` removes the thread.

When the session ends, `connection.rs` calls `end_archives()` next to `end_project_commands()`. It ends every pending archive and sets `header.errors[project]` to `NOT_CONFIRMED`.

The error shows under the project header in the existing `project-error-<id>` text. A new header command of that project clears it, as today.

### 5. Demo

The demo has no desktop version, so `can_archive` allows `ConnectionView::Demo` directly.

`crates/pi-remote-core/src/demo.rs`:

- Two new finished threads, listed after `demo-4`: `thread(summary("demo-17", "demo-website", "Publish the changelog", ThreadStatus::Idle, Some("done"), None, false), history(4), None)` and the same for `demo-18`, "Ship the docs", stage `Some("merged")`.
- `command` handles `ThreadAction::Archive` before the other actions: remove the thread with that id and every thread whose `summary.task_lead` or `summary.workflow_thread` is that id. Answer `command_result` ok, then a `state_change` (built like `change`, next `seq`) with `removed_threads` holding the removed ids. When the archived thread is the open one, set `open` to `None`. An unknown id keeps today's "Unknown thread." answer.

### 6. iOS

`apps/ios/Pi/Views/ThreadListView.swift`, on each `ThreadRowView` in the `ForEach` of `project.threads`, when `thread.canArchive`:

```swift
.swipeActions(edge: .trailing, allowsFullSwipe: true) {
    if thread.canArchive {
        Button("Archive", role: .destructive) { core.send(.archiveThread(thread: thread.id)) }
            .accessibilityIdentifier("archive-\(thread.id)")
    }
}
.contextMenu {
    if thread.canArchive {
        Button("Archive", systemImage: "archivebox") { core.send(.archiveThread(thread: thread.id)) }
            .accessibilityIdentifier("archive-menu-\(thread.id)")
    }
}
```

The `confirmationDialog` stays. Its destructive button sends `.confirmAction` and Cancel and dismissal send `.cancelConfirm`.

New UI test file `apps/ios/PiUITests/DemoTests+Archive.swift` with `testThreadRowsArchiveBySwipeAndLongPress` (see tasks).

## Spikes

- S1, the JSON of the new variant: scratch crate `/tmp/spike-phone-archive/s` with a unit variant under the envelope's serde attributes (`tag = "type", content = "content", rename_all = "snake_case"`). `cargo run` printed `{"type":"archive"}` and parsed it back to `Archive`.
- S2, older peers: the same scratch crate depends on the current `pi-remote-protocol`. `serde_json::from_str::<Message>` of the archive command above returned an error (`decodes archive: false`), and the same message with `stop` decoded (`true`). `Session::decrypt` (`crates/pi-remote-protocol/src/session.rs`) decodes with `serde_json::from_slice::<Message>`, and the desktop bridge (`crates/pi-remote-node/src/bridge.rs`, `Err(_) => self.drop_session(out)`) drops the session on any decrypt error. So the action needs a new version, and the phone must gate it.
- S3, the desktop path: read `handlePhoneCommand` (it checks `threadStarts`, then `findSessionByKey` -> "Unknown thread", then `archivedAt` -> "The thread is archived"), `archiveSession` (children, workflow tree, `archiveThreads`), `withActionErrorScope` (returns the state with `actionError` instead of throwing) and `WindowOwner.runStateAction` / `windowShowingSession` (a `null` window queues the action and applies no view).
- S4, version numbers in flight: `git show origin/jk:crates/pi-remote-protocol/src/lib.rs` has max 6. `origin/pi/sometimes-new-thre-ff37fb` (#225) and `origin/pi/i-thought-we-merge-a6cd0a` (#228) both set max 7. Decision 1 says how to resolve this. Rechecked during build: both have merged, and `origin/jk` has max 8 (`THREAD_MODEL_SINCE_VERSION` 7, `START_RETRY_SINCE_VERSION` 8), so archive takes 9.
- S6, full swipe in XCUITest: a throwaway worktree at `/tmp/spike-full-swipe` (removed afterwards, with its simulator) added `.swipeActions(edge: .trailing, allowsFullSwipe: true)` to the rows of `ThreadListView`, with an action that hid the row, and a UI test that dragged `row.coordinate(withNormalizedOffset: (0.95, 0.5))` to `(-0.3, 0.5)` with `press(forDuration: 0.05, thenDragTo:, withVelocity: .fast, thenHoldForDuration: 0)`. `node apps/ios/scripts/ios.mjs test --only PiUITests/SpikeFullSwipeTests/testFullSwipe` passed 5 rounds out of 5, each with a fresh launch of the demo. With `allowsFullSwipe: false` the same test failed (the row stayed). So the drag is a reliable check of the full swipe.
- S5, the finished rule: `stage_badge` in `mirror.rs` maps "done", "merged" and "closed" to the three finished tones, the same set as `isFinishedStage`. The projection (`phone-projection.ts`) sends `split.stage.toLowerCase()` and `split.title`.

## Review bar

The scenario checks prove:

- The protocol: the exact JSON of the archive command, the supported range 1 to 9 and `ARCHIVE_SINCE_VERSION` 9.
- The desktop, on the real Electron app with a test phone: an archive command archives the thread and the thread it started, the window that showed it moves to the New thread screen, the row leaves the sidebar, the phone gets `removed_threads` for both, and an archived or unknown thread gets "The thread is archived" or "Unknown thread".
- The core, with the fake shell and fake desktop: a finished thread is sent at once; a thread that is not done asks with the exact title and button; Cancel sends nothing; confirming sends; errors and a lost connection show on the project header; `can_archive` follows online, fresh, version 9, the demo and pending archives.
- iOS, on the simulator in the demo: the swipe button, the full swipe and the long press menu archive; a finished row archives with no dialog; a row that is not done shows the dialog with the exact text; Cancel keeps the row; Archive removes it.

They leave out (accepted risk):

- The real store's archive side effects (worktrees, scheduled tasks, workflow trees). They are the existing `archiveSession` with its own checks (thread-archive, task-archive specs). The e2e check covers one parent and one child.
- A desktop with several windows: only one window is checked.
- How the swipe action, the menu and the dialog look.

## Risks / Trade-offs

- A thread that changes stage while the dialog is open is archived on confirm with the old answer. The sidebar has the same gap, and the user confirmed archiving that thread.
- Another change that takes protocol version 9 before this one merges would force one more renumber, as decision 1 describes.
- The demo gets two more rows. UI tests that read the demo list are run in full (tasks) to catch any break.
