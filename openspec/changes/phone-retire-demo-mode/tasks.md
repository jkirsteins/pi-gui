## 0. Specs housekeeping

- [ ] 0.1 Commit, with the first code commit, the designer's uncommitted `openspec/` edits: the archive of `phone-archive-thread` and `phone-pill-model-mark` (deleted change folders, new folders under `openspec/changes/archive/`, updated main specs), the Purpose line of `openspec/specs/remote-client-core/spec.md`, and this change.

## 1. Core: remove the demo host

- [ ] 1.1 Delete `crates/pi-remote-core/src/demo.rs` and `mod demo;` in `src/lib.rs`.
- [ ] 1.2 In `src/effects.rs`, delete `Event::StartDemo` and `Event::DemoTick(u32)` with their doc comments. In `src/view.rs`, delete `ConnectionView::Demo` and its banner arm in the banner match (about line 1310).
- [ ] 1.3 In `src/app.rs`: delete `use crate::demo::DemoHost`, the fields `demo` and `demo_gen`, `start_demo`, `demo_timer`, `on_demo_tick`, and their two arms in the event match. In `transmit`, delete the `if let Some(demo)` block. In `stale`, delete the `Demo => false` arm. In `screen`, keep only `self.creds.is_some()`. In `can_start`, keep only the online branch. In `icon_key`, keep only the version check. In `offers_new_thread_options` and `offers_thread_model`, keep only the non-demo branch. In the New thread upload path, `on_push_token` and `on_notification_opened`, delete the `self.demo.is_none()` parts. In `start_pairing`, delete `ConnectionView::Demo` from the allowed states and the line `self.demo = None;`.
- [ ] 1.4 Keep only the desktop branch in: `src/header.rs` `can_header`, `src/backlog.rs` `offers_backlog`, `src/archive.rs` `can_archive`, `src/queue.rs` (the `ConnectionView::Demo ||` part of the queue gate), and `src/images.rs` `session_version` (delete the `if self.demo.is_some()` early return). In `src/notification_answers.rs`, keep only `self.creds.is_none()`. Reword every doc comment that names the demo so it does not.

## 2. Core tests

- [ ] 2.1 Delete `crates/pi-remote-core/tests/demo.rs`.
- [ ] 2.2 `tests/ffi.rs`: rewrite `a_shell_drives_the_core_through_the_ffi_bridge` as the delta's scenario says: `Start`, resolve the storage request with `stored_creds()`, assert a socket connect request and `ConnectionView::Connecting`, resolve the connect with `SocketEvent::Opened`, assert a timer request, resolve that timer with `()`, assert a new timer request, then keep the bad-bytes and unknown-id checks. Delete `last_text` if nothing uses it. Spike 1 in design.md shows this passes.
- [ ] 2.3 Delete the demo block at the end of each test, and keep the rest: `tests/archive.rs` (rename the test to `archive_is_offered_only_on_a_fresh_online_version_9_desktop`), `tests/push.rs` (rename to `the_push_token_goes_to_the_desktop_on_every_session`), `tests/project_header.rs` (both demo blocks), `tests/uploads.rs`, `tests/mirror.rs`, `tests/new_project.rs`, and `tests/screen.rs` (the demo row).
- [ ] 2.4 `tests/typegen.rs`: delete `"case demoTick"` from the list of internal events.
- [ ] 2.5 Run `cargo test --locked -p pi-remote-core` and `node scripts/check-remote-core-portable.mjs`. Both pass.

## 3. iOS app

- [ ] 3.1 `apps/ios/Pi/Views/PairView.swift`: delete the "Try demo" button (id `try-demo`).
- [ ] 3.2 `apps/ios/Pi/Shell/PushRouting.swift`: delete the `connection` parameter of `shouldAskPermission` and `PushRegistrar.viewChanged`; the rule is `screen == .threads` unless `PI_TEST_SEAMS` is "1". Update the doc comment. In `apps/ios/Pi/Views/RootView.swift`, delete the `connection` field of `PushKey` and pass only the screen.
- [ ] 3.3 `apps/ios/Pi/Views/ThreadScreen.swift`: delete the `#if DEBUG` `seamed` function, the `cardHeld` state and the `PI_TEST_COMPOSER` reads, so `shown` returns the core's parts. `apps/ios/Pi/Views/NewThreadSheet.swift`: delete the `PI_TEST_NEW_THREAD` seam, so `newThread` returns `core.view.newThread`.
- [ ] 3.4 `apps/ios/Pi/Shell/CoreShell.swift`: reword the comment that says "demo tick" (for example "on every timer tick").

## 4. iOS tests

- [ ] 4.1 Delete every `apps/ios/PiUITests/DemoTests*.swift` file (14 files, with `launchDemo`) and `apps/ios/PiUITests/BannerLayoutTests.swift`.
- [ ] 4.2 `apps/ios/PiUITests/LayoutTests.swift`: `walkScreens` ends after the scanner closes. Delete the `threadList` and `thread` cases of `Screen` and of `tooSmall`, and delete `testTranscriptControlsAreBigEnoughToTap`. Update the walk's comment.
- [ ] 4.3 `apps/ios/PiUITests/ScreenshotTests.swift`: drop the `thread-card` file name mapping; use `name`.
- [ ] 4.4 `apps/ios/PiUITests/PairingTests.swift`: delete the `Try demo` assertion. `apps/ios/PiUITests/PushRoutingTests.swift`: call `viewChanged(screen:)`, delete the demo step, and expect the request after the second view, as the delta says.
- [ ] 4.5 `apps/ios/scripts/ios.test.mjs`: set `testName` to `"PiUITests/PairingTests/testPasteAndScanFeedPairing"`.
- [ ] 4.6 Run `pnpm check:ios`, `node --test apps/ios/scripts/ios.test.mjs`, `node apps/ios/scripts/ios.mjs build` and `node apps/ios/scripts/ios.mjs test`. All pass.

## 5. Docs and the final check

- [ ] 5.1 `docs/remote-architecture.md`, decision 8: delete the sentence "A built-in demo mode lets App Review and screenshots work without a desktop."
- [ ] 5.2 Run `sh -c '! git grep -n -i -E "demo|PI_TEST_COMPOSER|PI_TEST_NEW_THREAD" -- crates/pi-remote-core apps/ios docs/remote-architecture.md'`. It passes.
- [ ] 5.3 The pull request body states that App Review has no desktop-free path after this change: a reviewer must pair with a running pi-gui desktop, and `ScreenshotTests` captures only the pairing screens.
