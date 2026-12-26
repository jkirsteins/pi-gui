## 0. Specs housekeeping

- [x] 0.1 Commit, with the first code commit, the designer's uncommitted `openspec/` edits: the archive of `phone-archive-thread` and `phone-pill-model-mark` (deleted change folders, new folders under `openspec/changes/archive/`, updated main specs), the Purpose line of `openspec/specs/remote-client-core/spec.md`, and this change.

## 1. Core: remove the demo host

- [x] 1.1 Delete `crates/pi-remote-core/src/demo.rs` and `mod demo;` in `src/lib.rs`.
- [x] 1.2 In `src/effects.rs`, delete `Event::StartDemo` and `Event::DemoTick(u32)` with their doc comments. In `src/view.rs`, delete `ConnectionView::Demo` and its banner arm in the banner match (about line 1310).
- [x] 1.3 In `src/app.rs`: delete `use crate::demo::DemoHost`, the fields `demo` and `demo_gen`, `start_demo`, `demo_timer`, `on_demo_tick`, and their two arms in the event match. In `transmit`, delete the `if let Some(demo)` block. In `stale`, delete the `Demo => false` arm. In `screen`, keep only `self.creds.is_some()`. In `can_start`, keep only the online branch. In `icon_key`, keep only the version check. In `offers_new_thread_options` and `offers_thread_model`, keep only the non-demo branch. In the New thread upload path, `on_push_token` and `on_notification_opened`, delete the `self.demo.is_none()` parts. In `start_pairing`, delete `ConnectionView::Demo` from the allowed states and the line `self.demo = None;`.
- [x] 1.4 Keep only the desktop branch in: `src/header.rs` `can_header`, `src/backlog.rs` `offers_backlog`, `src/archive.rs` `can_archive`, `src/queue.rs` (the `ConnectionView::Demo ||` part of the queue gate), and `src/images.rs` `session_version` (delete the `if self.demo.is_some()` early return). In `src/notification_answers.rs`, keep only `self.creds.is_none()`. Reword every doc comment that names the demo so it does not.

## 2. Core tests

- [x] 2.1 Delete `crates/pi-remote-core/tests/demo.rs`.
- [x] 2.2 `tests/ffi.rs`: rewrite `a_shell_drives_the_core_through_the_ffi_bridge` as the delta's scenario says: `Start`, resolve the storage request with `stored_creds()`, assert a socket connect request and `ConnectionView::Connecting`, resolve the connect with `SocketEvent::Opened`, assert a timer request, resolve that timer with `()`, assert a new timer request, then keep the bad-bytes and unknown-id checks. Delete `last_text` if nothing uses it. Spike 1 in design.md shows this passes.
- [x] 2.3 Delete the demo block at the end of each test, and keep the rest: `tests/archive.rs` (rename the test to `archive_is_offered_only_on_a_fresh_online_version_9_desktop`), `tests/push.rs` (rename to `the_push_token_goes_to_the_desktop_on_every_session`), `tests/project_header.rs` (both demo blocks), `tests/uploads.rs`, `tests/mirror.rs`, `tests/new_project.rs`, and `tests/screen.rs` (the demo row).
- [x] 2.4 `tests/typegen.rs`: delete `"case demoTick"` from the list of internal events.
- [x] 2.5 Run `cargo test --locked -p pi-remote-core` and `node scripts/check-remote-core-portable.mjs`. Both pass.

## 3. iOS app

- [x] 3.1 `apps/ios/Pi/Views/PairView.swift`: delete the "Try demo" button (id `try-demo`).
- [x] 3.2 `apps/ios/Pi/Shell/PushRouting.swift`: delete the `connection` parameter of `shouldAskPermission` and `PushRegistrar.viewChanged`; the rule is `screen == .threads` unless `PI_TEST_SEAMS` is "1". Update the doc comment. In `apps/ios/Pi/Views/RootView.swift`, delete the `connection` field of `PushKey` and pass only the screen.
- [x] 3.3 `apps/ios/Pi/Views/ThreadScreen.swift`: delete the `#if DEBUG` `seamed` function, the `cardHeld` state and the `PI_TEST_COMPOSER` reads, so `shown` returns the core's parts. `apps/ios/Pi/Views/NewThreadSheet.swift`: delete the `PI_TEST_NEW_THREAD` seam, so `newThread` returns `core.view.newThread`.
- [x] 3.4 `apps/ios/Pi/Shell/CoreShell.swift`: reword the comment that says "demo tick" (for example "on every timer tick").

## 4. iOS tests

- [x] 4.1 Delete every `apps/ios/PiUITests/DemoTests*.swift` file (14 files, with `launchDemo`) and `apps/ios/PiUITests/BannerLayoutTests.swift`.
- [x] 4.2 `apps/ios/PiUITests/LayoutTests.swift`: `walkScreens` ends after the scanner closes. Delete the `threadList` and `thread` cases of `Screen` and of `tooSmall`, and delete `testTranscriptControlsAreBigEnoughToTap`. Update the walk's comment.
- [x] 4.3 `apps/ios/PiUITests/ScreenshotTests.swift`: drop the `thread-card` file name mapping; use `name`.
- [x] 4.4 `apps/ios/PiUITests/PairingTests.swift`: delete the `Try demo` assertion. `apps/ios/PiUITests/PushRoutingTests.swift`: call `viewChanged(screen:)`, delete the demo step, and expect the request after the second view, as the delta says.
- [x] 4.5 `apps/ios/scripts/ios.test.mjs`: set `testName` to `"PiUITests/PairingTests/testPasteAndScanFeedPairing"`.
- [x] 4.6 Run `pnpm check:ios`, `node --test apps/ios/scripts/ios.test.mjs`, `node apps/ios/scripts/ios.mjs build` and `node apps/ios/scripts/ios.mjs test`. All pass.

## 5. Docs and the final check

- [x] 5.1 `docs/remote-architecture.md`, decision 8: delete the sentence "A built-in demo mode lets App Review and screenshots work without a desktop."
- [x] 5.2 Run `sh -c '! git grep -n -i -E "demo|PI_TEST_COMPOSER|PI_TEST_NEW_THREAD" -- crates/pi-remote-core apps/ios docs/remote-architecture.md'`. It passes.
- [x] 5.3 The pull request body states that App Review has no desktop-free path after this change: a reviewer must pair with a running pi-gui desktop, and `ScreenshotTests` captures only the pairing screens.

## Review fix round 1

- [x] R1.1 Accepted under blocking rule 5 (lifecycle rule 1: nothing outside the approved contract; the proposal says the protocol does not change). Cause: commit c70e5ebb5 archived `phone-archive-thread`, whose MODIFIED block for "Peers agree on a protocol version in the handshake" was written when the crate supported versions 1 to 9. The archive replaced the current text (1 to 12, with the backlog, New project and queue gates) in `openspec/specs/remote-protocol/spec.md`. The code still says 1 to 12 (`crates/pi-remote-protocol/src/lib.rs:35`, `SUPPORTED_VERSIONS`). Fix, in `openspec/specs/remote-protocol/spec.md` only, requirement "Peers agree on a protocol version in the handshake", three lines:
  - Requirement text: replace `The crate SHALL support versions 1 to 9. Each feature's first version is a `*_SINCE_VERSION` constant of the crate; the `archive` thread action needs version 9.` with `The crate SHALL support versions 1 to 12. Each feature's first version is a `*_SINCE_VERSION` constant of the crate; the `archive` thread action needs version 9, the backlog messages need version 10, the New project messages need version 11 and the queue actions need version 12.`
  - Scenario line: replace `the crate's own supported range is 1 to 9, and both sessions of the second pair report version 9` with `the crate's own supported range is 1 to 12, and both sessions of the second pair report version 12`.
  - Scenario line: replace `its `START_RETRY_SINCE_VERSION` is 8 and its `ARCHIVE_SINCE_VERSION` is 9` with `its `START_RETRY_SINCE_VERSION` is 8, its `ARCHIVE_SINCE_VERSION` is 9, its `BACKLOG_SINCE_VERSION` is 10, its `NEW_PROJECT_SINCE_VERSION` is 11 and its `QUEUE_SINCE_VERSION` is 12`.
  - Keep the new requirement "The envelope carries a thread archive action" and the `provider` edit of "A thread summary carries optional task and workflow fields"; both match the code (`envelope.rs:278-280`).
  - Do not edit the archived change folder `openspec/changes/archive/2026-12-26-phone-archive-thread/`; it is history.
  - Prove it: (a) `git diff $(git merge-base HEAD origin/jk) HEAD -- openspec/specs/remote-protocol/spec.md | grep '^-[^-]'` prints only the old `ThreadSummary` requirement line (the provider edit), and no handshake line. It prints the handshake line before the fix. (b) `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version` passes. (c) `openspec validate phone-retire-demo-mode --strict` passes, and a scratch archive (`cp -R openspec /tmp/x && cd /tmp/x && openspec archive phone-retire-demo-mode --yes`) leaves "versions 1 to 12" in `openspec/specs/remote-protocol/spec.md`.
  - Commit as "Restore the 1 to 12 handshake spec lost in the phone-archive-thread archive" and push.

No scenario of this change is added, removed or reworded. The fix restores a main spec that this change's delta does not touch.

## Merge with jk

Background: `jk` gained the lead decisions work (`decisions.rs`, protocol version 13) and the "drop connection-lost project errors" change, and archived `phone-archive-thread` itself. A trial merge of `origin/jk` (at 0ee2d1671) into this branch conflicts in 10 files. The designer resolved it in a throwaway worktree with the steps below. Then `cargo test --locked -p pi-remote-core` (29 test binaries), `cargo clippy --locked -p pi-remote-core --all-targets -- -D warnings`, `node scripts/check-remote-core-portable.mjs`, `cargo test -p pi-remote-protocol --test versions`, `node apps/ios/scripts/ios.mjs build` (warning check clean), `pnpm check:ios` and the "no demo" grep all passed. No rebase and no force-push: this is one merge commit.

The designer already updated this archived change's delta in `specs/` to the jk-based text (step M4.3 uses it). Commit that edit with the merge.

- [x] M1 `git fetch origin && git merge origin/jk`. Resolve the code conflicts:
  - `crates/pi-remote-core/src/demo.rs`, `apps/ios/PiUITests/DemoTests+Pills.swift`, `apps/ios/PiUITests/DemoTests+Queue.swift`: keep them deleted (`git rm -f`). Also `git rm -f apps/ios/PiUITests/DemoTests+Decisions.swift` (new on jk, demo-only).
  - `crates/pi-remote-core/src/lib.rs`: the conflict becomes the single line `mod decisions;` (no `mod demo;`).
  - `crates/pi-remote-core/src/header.rs` `send_project_command`: take this branch's order. jk moved the pending push before `transmit` only because the demo answered inside `transmit`. The function body after the `let run = ...;` statement is exactly: `let result = self.transmit(&Message::ProjectCommand { id: id.clone(), project: project.to_owned(), action });`, then `let Ok(send) = result else { return Command::done(); };`, then `self.command_counter += 1;`, then `self.clear_origin_error(project, origin, run.as_deref());`, then `self.header.pending.push(PendingProjectCommand { id, project: project.to_owned(), origin, starts_run, run });`, then `send`. Drop jk's `self.header.pending.retain(|c| c.id != id);` line. Keep jk's `Origin::Decisions` arm in `clear_origin_error`.
  - `crates/pi-remote-core/tests/archive.rs`: take jk's side (no error after the lost connection, then reconnect and same snapshot, still no error) and delete jk's trailing demo block (`let mut demo = Shell::new();` ... `all_rows(&demo, true);`). Keep this branch's test name `archive_is_offered_only_on_a_fresh_online_version_9_desktop`.
- [x] M2 `crates/pi-remote-core/src/decisions.rs` (new on jk, merges without a conflict but does not build):
  - `offers_decisions`: body becomes `self.state == ConnectionView::Online && !self.stale() && self.session_version() >= Some(DECISIONS_SINCE_VERSION)`; doc comment `/// Whether decisions are possible: an online, current desktop that has them.`
  - In `set_decision`, replace the comment `// The demo answers inside `send_command`, so the sheet waits for the id before the send.` with `// The sheet waits for the command's id, and stops waiting when nothing was sent.` Keep the code.
  - `transmit` now takes `&Message` on this branch: change `self.transmit(Message::ThreadDecisionsRequest { thread })`, `self.transmit(Message::ProjectDecisionsRequest { project })` and, in `refresh_decisions`, `self.transmit(message)` to pass a reference.
- [x] M3 `crates/pi-remote-core/tests/decisions.rs`: move the two demo tests to the paired host of `tests/common` and keep `an_older_desktop_has_no_decisions_and_a_current_one_is_asked_again_after_a_pick` unchanged. Replace everything from `fn demo() -> Shell {` up to that third test with the code below, change the module doc to `//! Tests for the decision entries and the Decisions sheets, against a fake desktop.`, and set the protocol import to `use pi_remote_protocol::{DecidedBy, DecisionEntry, DecisionRow, DecisionType, DecisionValue, EntryKind, Message, ProjectAction, TaskThread, ThreadAction, ThreadStatus, ThreadSummary, TranscriptEntry, VersionRange};`. Run `cargo fmt -p pi-remote-core`. What moves and what is dropped:
  - Kept on the paired host: the lead's decision entry item, `can_decide` for a lead and a workflow thread, the workflow lead's entry with its subtask, no control and no request for a plain thread, the thread sheet showing the desktop's rows, and the project sheet request and its `set_decision_default` command.
  - Dropped (demo-only): the demo's 11 rows and the pin, reset and default values that the demo host computed. On a paired phone those values come from the desktop, whose tests cover them (lead-decisions spec).

```rust
/// Task lead "L", workflow thread "W" and plain thread "N", all in project "P".
fn decision_threads() -> Vec<ThreadSummary> {
    let pill = |id: &str, label: &str| TaskThread {
        id: id.into(),
        label: label.into(),
        status: ThreadStatus::Idle,
        needs_you: false,
        rolled_up_running: false,
        quiet_mark: None,
        provider: None,
    };
    let mut lead = thread("L", "P", "Lead", ThreadStatus::Idle);
    lead.task_threads = vec![pill("L", "Lead")];
    let mut workflow = thread("W", "P", "Run epic", ThreadStatus::Idle);
    workflow.workflow_threads = vec![pill("W", "Workflow")];
    vec![lead, workflow, thread("N", "P", "Plain", ThreadStatus::Idle)]
}

/// Opens a thread and delivers the snapshot `seq` with its transcript.
fn open(
    shell: &mut Shell,
    desktop: &mut FakeDesktop,
    seq: u32,
    thread: &str,
    entries: Vec<TranscriptEntry>,
) {
    shell.send(Event::OpenThread {
        thread: thread.into(),
    });
    desktop.read(shell);
    shell.deliver(
        desktop,
        &snapshot(
            seq,
            vec![project("P", "P")],
            decision_threads(),
            Some(page(thread, 0, entries)),
        ),
    );
}

/// A shell paired with a current desktop, with the task lead "L" open; its entry was decided by the lead.
fn paired_with_decision_threads(desktop: &mut FakeDesktop) -> Shell {
    let mut shell = paired_online(desktop);
    open(&mut shell, desktop, 1, "L", vec![decision_entry(0, DecidedBy::Lead, None)]);
    shell
}

fn decision_entry(index: u32, decided_by: DecidedBy, subtask: Option<&str>) -> TranscriptEntry {
    let mut entry = entry(index, EntryKind::Decision, "", false);
    entry.decision = Some(DecisionEntry {
        decision_type: DecisionType::Question,
        label: "Questions".into(),
        decided_by,
        subtask: subtask.map(str::to_owned),
        what: "Picked the first option".into(),
        why: "It is the smallest change".into(),
        cost: "None".into(),
        impact: "The card is answered".into(),
    });
    entry
}

fn value_of(view: &ViewModel, decision_type: &str) -> (DecisionValueView, bool) {
    let rows = &view.decisions.as_ref().expect("a sheet is open").rows;
    let row = rows
        .iter()
        .find(|row| row.decision_type == decision_type)
        .expect("the row");
    (row.value, row.pinned)
}

#[test]
fn a_task_lead_shows_its_decision_entry_and_reads_and_sets_its_sheet() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_with_decision_threads(&mut desktop);
    let view = shell.view().thread.expect("open");
    assert!(view.can_decide);
    assert!(view.items.iter().any(|item| matches!(
        item,
        ItemView::Decision { decided_by, label, what, .. }
            if decided_by == "Decided by the lead" && label == "Questions" && what.starts_with("Picked")
    )));

    shell.send(Event::OpenThreadDecisions);
    assert!(desktop.read(&shell).contains(&Message::ThreadDecisionsRequest { thread: "L".into() }));
    let row = |value, pinned| DecisionRow {
        decision_type: DecisionType::Done,
        label: "Done".into(),
        value,
        pinned,
    };
    shell.deliver(
        &mut desktop,
        &Message::ThreadDecisions {
            thread: "L".into(),
            rows: vec![row(DecisionValue::Lead, true)],
        },
    );
    let sheet = shell.view().decisions.expect("sheet");
    assert!(!sheet.project);
    assert_eq!(value_of(&shell.view(), "done"), (DecisionValueView::Lead, true));

    shell.send(Event::CloseDecisions);
    shell.send(Event::OpenProjectDecisions {
        project: "P".into(),
    });
    assert!(desktop.read(&shell).contains(&Message::ProjectDecisionsRequest { project: "P".into() }));
    shell.deliver(
        &mut desktop,
        &Message::ProjectDecisions {
            project: "P".into(),
            rows: vec![row(DecisionValue::Ask, false)],
        },
    );
    assert!(shell.view().decisions.expect("sheet").project);
    shell.send(Event::SetDecisionDefault {
        decision_type: "done".into(),
        value: "lead".into(),
    });
    assert!(desktop.read(&shell).iter().any(|m| matches!(
        m,
        Message::ProjectCommand { project, action: ProjectAction::SetDecisionDefault { decision_type: DecisionType::Done, value: DecisionValue::Lead }, .. }
            if project == "P"
    )));
}

#[test]
fn a_workflow_thread_shows_a_workflow_lead_entry_and_a_plain_thread_has_no_control() {
    let mut desktop = FakeDesktop::new();
    let mut shell = paired_with_decision_threads(&mut desktop);
    open(
        &mut shell,
        &mut desktop,
        2,
        "W",
        vec![decision_entry(0, DecidedBy::WorkflowLead, Some("TASK-1.2"))],
    );
    let view = shell.view().thread.expect("open");
    assert!(view.can_decide);
    assert!(view.items.iter().any(|item| matches!(
        item,
        ItemView::Decision { decided_by, subtask: Some(subtask), .. }
            if decided_by == "Decided by the workflow lead" && subtask == "TASK-1.2"
    )));

    open(&mut shell, &mut desktop, 3, "N", vec![]);
    assert!(!shell.view().thread.expect("open").can_decide);
    shell.send(Event::OpenThreadDecisions);
    assert!(shell.view().decisions.is_none());
    assert!(!desktop.read(&shell).iter().any(|m| matches!(m, Message::ThreadDecisionsRequest { .. })));
}
```

- [x] M4 Main specs. Do not hand-merge the conflict hunks. Rebuild the four conflicted files from jk and re-apply the archived deltas:
  1. `git checkout origin/jk -- openspec/specs/desktop-remote-api/spec.md openspec/specs/ios-app/spec.md openspec/specs/remote-client-core/spec.md openspec/specs/remote-protocol/spec.md`. jk's `desktop-remote-api` already holds every requirement this branch had there, plus the decision ones.
  2. jk still has `phone-pill-model-mark` as an open change; this branch archived it, so the merge deletes `openspec/changes/phone-pill-model-mark/` (keep it deleted). Re-apply its delta: `cp -R openspec/changes/archive/2026-12-26-phone-pill-model-mark openspec/changes/tmp-pill-model-mark && openspec archive tmp-pill-model-mark --yes`.
  3. Re-apply this change's jk-based delta: `cp -R openspec/changes/archive/2026-12-26-phone-retire-demo-mode openspec/changes/tmp-retire-demo && openspec archive tmp-retire-demo --yes`.
  4. Delete the two new archive folders: `rm -rf openspec/changes/archive/*-tmp-pill-model-mark openspec/changes/archive/*-tmp-retire-demo`.
  5. In `openspec/specs/remote-client-core/spec.md`, line 5 of the Purpose: replace `view models, a demo host, and the FFI object` with `view models, and the FFI object`.
  6. In `openspec/specs/remote-protocol/spec.md`, requirement "Peers agree on a protocol version in the handshake" (jk has the same 1 to 9 regression that R1.1 fixed; the code says 1 to 13): replace `The crate SHALL support versions 1 to 9. Each feature's first version is a `*_SINCE_VERSION` constant of the crate; the `archive` thread action needs version 9.` with `The crate SHALL support versions 1 to 13. Each feature's first version is a `*_SINCE_VERSION` constant of the crate; the `archive` thread action needs version 9, the backlog messages need version 10, the New project messages need version 11, the queue actions need version 12 and the decision messages need version 13.`; replace `the crate's own supported range is 1 to 9, and both sessions of the second pair report version 9` with `the crate's own supported range is 1 to 13, and both sessions of the second pair report version 13`; replace `its `START_RETRY_SINCE_VERSION` is 8 and its `ARCHIVE_SINCE_VERSION` is 9` with `its `START_RETRY_SINCE_VERSION` is 8, its `ARCHIVE_SINCE_VERSION` is 9, its `BACKLOG_SINCE_VERSION` is 10, its `NEW_PROJECT_SINCE_VERSION` is 11, its `QUEUE_SINCE_VERSION` is 12 and its `DECISIONS_SINCE_VERSION` is 13`.
  - Expected result: `ios-app` main spec has the same requirement headings as before the merge (jk's new iOS requirements were all demo-based and are removed by the delta). `git grep -n -i demo -- openspec/specs/remote-client-core openspec/specs/ios-app` finds only the requirement "The phone has no demo mode".
- [x] M5 Run and report: `cargo test --locked -p pi-remote-core`, `cargo clippy --locked -p pi-remote-core --all-targets -- -D warnings`, `node scripts/check-remote-core-portable.mjs`, `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version`, `sh -c '! git grep -n -i -E "demo|PI_TEST_COMPOSER|PI_TEST_NEW_THREAD" -- crates/pi-remote-core apps/ios docs/remote-architecture.md'`, `pnpm check:ios`, `node apps/ios/scripts/ios.mjs build`, and `node apps/ios/scripts/ios.mjs test`. Commit the merge (with the designer's edits to this archived change) and push. No rebase, no force-push.

Contract changes in this merge (the delta in `specs/` already says this):
- `remote-client-core` ADDED "Archive is offered only when a current desktop can take it": reworded to jk's newer text (a lost connection leaves no error on the project header, also after a reconnect) instead of "Not confirmed: the connection was lost.". Same check command.
- `remote-client-core` MODIFIED "The header menu sends one project command at a time and shows the desktop's answer": reworded to jk's newer text (a lost session shows no error, also after a reconnect), with only "not the demo" taken out. Same check command.
- `ios-app` REMOVED two more requirements that jk added with demo-only UI checks: "A decision entry stands out in the phone transcript" and "The phone sets a thread's decisions and a project's defaults".
- No scenario is added. The protocol handshake fix (M4.6) is in a main spec this change's delta does not touch.

## Merge with jk (2)

Background: `jk` (at 9880bbbb6) added the phone side panel with Intent and Workflow tabs, more demo content, a simulator run lock in `ios.mjs`, and the workflow board in the core and protocol. A trial merge into this branch conflicts in 10 files. The designer resolved it in a throwaway worktree with the steps below. Then all of these passed: `cargo test --locked -p pi-remote-core` (no failures), `cargo clippy --locked -p pi-remote-core --all-targets -- -D warnings`, `node scripts/check-remote-core-portable.mjs`, `node scripts/check-cargo-test.mjs pi-remote-protocol versions overlapping_ranges_agree_on_the_highest_common_version`, `node --test apps/ios/scripts/ios.test.mjs` (10 pass), `pnpm check:ios`, `node apps/ios/scripts/ios.mjs build` (warning check clean) and the "no demo" grep. One merge commit, no rebase, no force-push.

The designer already added three REMOVED requirements to this archived change's `specs/ios-app/spec.md` (step N3 uses it). Commit that edit with the merge.

- [x] N1 `git fetch origin && git merge origin/jk`. Resolve:
  - Keep deleted: `crates/pi-remote-core/src/demo.rs`, `crates/pi-remote-core/tests/demo.rs`, `apps/ios/PiUITests/DemoTests.swift`, `DemoTests+Intent.swift`, `DemoTests+Pills.swift`, `DemoTests+Queue.swift`, `DemoTests+QuietMarks.swift` (`git rm -f`). Also `git rm -f apps/ios/PiUITests/DemoTests+Rows.swift apps/ios/PiUITests/DemoTests+SidePanel.swift`, which jk added and which merge in without a conflict. All are demo-only UI tests.
  - `apps/ios/PiUITests/LayoutTests.swift`: drop jk's side of the conflict (the demo walk with the side panel button). `walkScreens` still ends after the scanner closes.
  - `apps/ios/scripts/ios.test.mjs`: take jk's side (the `macOnly` skip object and its comment), with `testName` set to `"PiUITests/PairingTests/testPasteAndScanFeedPairing"`.
  - No core source change is needed: jk's new core code (workflow board, side panel views) does not use the demo. jk's only change to `tests/demo.rs` (intent asserts) goes away with the file. The intent logic stays covered by `tests/intent.rs`.
- [x] N2 Nothing moves to the paired host in this round: the only demo-dependent tests are UI tests, and the core already tests the workflow board (`tests/workflow_board.rs`) and intents (`tests/intent.rs`) on the paired host.
- [x] N3 Main specs. Only `openspec/specs/ios-app/spec.md` conflicts. Rebuild it from jk and re-apply this change's delta:
  1. `git checkout origin/jk -- openspec/specs/ios-app/spec.md`
  2. `cp -R openspec/changes/archive/2026-12-26-phone-retire-demo-mode openspec/changes/tmp-retire-demo && openspec archive tmp-retire-demo --yes`
  3. `rm -rf openspec/changes/archive/*-tmp-retire-demo`
  - Expected: `grep -c -i demo openspec/specs/ios-app/spec.md` prints 0. The requirement headings match the branch before the merge, plus jk's new "UI test runs of one worktree take turns and replace a simulator that does not answer". The other main specs merge without conflicts; the handshake text already says 1 to 13, which matches the code.
- [x] N4 Run the commands of the background paragraph, plus `node apps/ios/scripts/ios.mjs test`. Commit the merge with the designer's edits to this archived change, and push.

Contract changes in this merge (the delta in `specs/ios-app/spec.md` already says this):
- `ios-app` REMOVED three requirements that jk added with demo-only checks: "Demo UI tests open a row only after it is on screen", "The thread screen has a side panel whose first tab is Intent" (including its layout scenario, which walks demo threads), and "A workflow thread's side panel has a Workflow tab with the board".
- No scenario is added or reworded.
