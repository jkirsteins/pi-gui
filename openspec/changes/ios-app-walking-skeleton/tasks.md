# Tasks

All paths are relative to the repository root. Read `design.md` first. It explains every choice below. For each scenario, write its test first, see it fail, then implement. Commit and push after each group whose scenarios pass. Run Rust commands with `~/.cargo/bin` first on `PATH`. The first commit also commits this change folder.

## 1. Core view model: screen, banner and tool groups

- [ ] 1.1 Add the types of design.md Decision 3 to `crates/pi-remote-core/src/view.rs`. Add `screen` and `banner` to `ViewModel`, and `items` after `entries` in `ThreadView`. No field or case name may be a Swift keyword (design.md spike 1).
- [ ] 1.2 Write `crates/pi-remote-core/tests/screen.rs` with `screen_and_banner_follow_the_connection`. Use `tests/common/mod.rs` (`Shell`, `FakeDesktop`) as `tests/pairing.rs` and `tests/connection.rs` do. Bring one core into each row of the scenario's table, and assert the banner's title, detail and tone exactly. For "incompatible, desktop 0 to 0" give the fake desktop the range `{ min: 0, max: 0 }`. Assert the screen in each case the scenario's AND line names. See it fail.
- [ ] 1.3 Implement `Model::screen` and `banner(state, stale)` in `src/view.rs` per design.md Decision 3, and set both in `RemoteCore::view`. Verify: `node scripts/check-cargo-test.mjs pi-remote-core screen screen_and_banner_follow_the_connection` passes.
- [ ] 1.4 Write `crates/pi-remote-core/tests/items.rs` with `consecutive_tool_entries_fold_into_one_group`, exactly as its scenario says. See it fail.
- [ ] 1.5 Write `src/items.rs` per design.md Decision 3 and set `items` in `RemoteCore::view`. Verify: the items check passes.

## 2. Demo content

- [ ] 2.1 Change `src/demo.rs` per design.md Decision 4: a `REPLY` of at least 120 words, and the 6 entries of `demo-3`.
- [ ] 2.2 Verify: `node scripts/check-cargo-test.mjs pi-remote-core demo demo_host_simulates_a_desktop_inside_the_core`, `node scripts/check-cargo-test.mjs pi-remote-core ffi a_shell_drives_the_core_through_the_ffi_bridge` and `node scripts/check-remote-core-portable.mjs` still pass. Then run `node scripts/check-rust.mjs` (format, clippy with warnings denied, tests).

## 3. Build: bindings, Xcode project and the script

- [ ] 3.1 Add `crates/pi-remote-core/boltffi.toml` and `src/bin/codegen.rs` with its `[[bin]]` entry per design.md Decision 1. Add `/apps/ios/generated/` and `/apps/ios/*.xcodeproj/` to `.gitignore`.
- [ ] 3.2 Write `apps/ios/project.yml` per design.md Decision 1, with the four guardrail settings in the project-level `settings.base`. Write a minimal `apps/ios/Pi/PiApp.swift` that shows the banner title with `Text(verbatim:)`, so the project builds.
- [ ] 3.3 Write `apps/ios/scripts/ios.mjs` with `buildApp`, `build` and `test` per design.md Decision 1. Sign to run locally (`CODE_SIGN_IDENTITY=-`), never `CODE_SIGNING_ALLOWED=NO`, because the Keychain then fails with -34018. Create a new simulator per `test` run, and delete it in a `finally` path that also runs on failure and on SIGINT.
- [ ] 3.4 Verify: `node apps/ios/scripts/ios.mjs build` passes. Temporarily remove `NSCameraUsageDescription` from `project.yml`, see the command fail, then put it back.
- [ ] 3.5 Add `guardrails` to `ios.mjs` per design.md Decision 2. Verify: `node apps/ios/scripts/ios.mjs guardrails` passes. Then temporarily set `SWIFT_TREAT_WARNINGS_AS_ERRORS: NO` in `project.yml` and see it fail; put it back. Temporarily disable the warning-line rule in `buildApp` and see the XCTest probe fail the check; put it back.
- [ ] 3.6 Write `apps/ios/README.md`: the tools needed (Xcode, xcodegen, rustup), the three commands with their options, the guardrails and the rule that UI test classes are `@MainActor`, and where the output goes. Add `apps/ios/` to the repository layout table in `docs/remote-architecture.md`.

## 4. Swift shell and screens

- [ ] 4.1 Write `apps/ios/Pi/Shell/CoreShell.swift`, `Keychain.swift`, `Sockets.swift` and `NetworkReporter.swift` per design.md Decision 5. Finish `PiApp.swift` with the start, foreground and network reports, and add the debug-only "Simulate network change" button of design.md Decision 6.
- [ ] 4.2 Write the screens of design.md Decision 6 with the accessibility identifiers of its table: `RootView`, `BannerBar`, `PairView`, `ScannerSheet`, `ThreadListView`, `ThreadScreen`, `MessageView`, `ToolGroupView` and `ComposerBar`. Swift holds no business logic. It only draws the view model and sends events. Show every string from the view model with `Text(verbatim:)`.
- [ ] 4.3 Write `apps/ios/PiUITests/Support.swift` and `PairingTests.swift` with `testPasteAndScanFeedPairing`. Launch with `app.launchEnvironment["PI_TEST_SCAN_RESULT"]` for the scan part. Verify: `node apps/ios/scripts/ios.mjs test --only PiUITests/PairingTests/testPasteAndScanFeedPairing` passes.
- [ ] 4.4 Write `apps/ios/PiUITests/DemoTests.swift` with `testThreadListGroupsByProject`, `testOpenThreadStreamsAndLoadsOlder`, `testToolCallsFold` and `testComposerSendsSteersQueuesAndStops`, exactly as their scenarios say and per design.md Decision 7. Compare frames instead of asking `isHittable` of an element off screen. Verify: each passes with `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/<test name>`, and `node apps/ios/scripts/ios.mjs test` passes as a whole.

## 5. End-to-end test against a real desktop

- [ ] 5.1 Move `turnOn` from `apps/desktop/tests/core/remote-api.spec.ts` to `apps/desktop/tests/helpers/remote-bridge.ts` as `turnOnPhoneAccess(window)`, and import it in `remote-api.spec.ts`. Verify: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a paired phone gets the thread list and live numbered changes"` still passes.
- [ ] 5.2 Write `apps/ios/PiUITests/DesktopE2ETests.swift` with `testPairsFollowsAndReconnects` per design.md Decision 7, including the network-change step through the debug seam. While writing it, temporarily make `pathUpdated()` skip every update, see the step fail, then restore it.
- [ ] 5.3 Write `apps/desktop/tests/production/ios-app.spec.ts` with "the simulator app pairs, follows a thread and reconnects" per design.md Decision 8. Verify: its scenario's check passes.
- [ ] 5.4 Run `pnpm check` (format, lint, architecture, typecheck and baseline tests), `node scripts/check-rust.mjs` and `node apps/ios/scripts/ios.mjs guardrails`, and fix what fails.
