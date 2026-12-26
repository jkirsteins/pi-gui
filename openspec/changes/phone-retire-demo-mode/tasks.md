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
