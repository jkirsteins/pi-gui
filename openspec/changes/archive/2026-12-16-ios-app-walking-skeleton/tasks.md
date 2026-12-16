# Tasks

All paths are relative to the repository root. Read `design.md` first. It explains every choice below. For each scenario, write its test first, see it fail, then implement. Commit and push after each group whose scenarios pass. Run Rust commands with `~/.cargo/bin` first on `PATH`. The first commit also commits this change folder.

## 1. Core view model: screen, banner and tool groups

- [x] 1.1 Add the types of design.md Decision 3 to `crates/pi-remote-core/src/view.rs`. Add `screen` and `banner` to `ViewModel`, and `items` after `entries` in `ThreadView`. No field or case name may be a Swift keyword (design.md spike 1).
- [x] 1.2 Write `crates/pi-remote-core/tests/screen.rs` with `screen_and_banner_follow_the_connection`. Use `tests/common/mod.rs` (`Shell`, `FakeDesktop`) as `tests/pairing.rs` and `tests/connection.rs` do. Bring one core into each row of the scenario's table, and assert the banner's title, detail and tone exactly. For "incompatible, desktop 0 to 0" give the fake desktop the range `{ min: 0, max: 0 }`. Assert the screen in each case the scenario's AND line names. See it fail.
- [x] 1.3 Implement `Model::screen` and `banner(state, stale)` in `src/view.rs` per design.md Decision 3, and set both in `RemoteCore::view`. Verify: `node scripts/check-cargo-test.mjs pi-remote-core screen screen_and_banner_follow_the_connection` passes.
- [x] 1.4 Write `crates/pi-remote-core/tests/items.rs` with `consecutive_tool_entries_fold_into_one_group`, exactly as its scenario says. See it fail.
- [x] 1.5 Write `src/items.rs` per design.md Decision 3 and set `items` in `RemoteCore::view`. Verify: the items check passes.

## 2. Demo content

- [x] 2.1 Change `src/demo.rs` per design.md Decision 4: a `REPLY` of at least 120 words, and the 6 entries of `demo-3`.
- [x] 2.2 Verify: `node scripts/check-cargo-test.mjs pi-remote-core demo demo_host_simulates_a_desktop_inside_the_core`, `node scripts/check-cargo-test.mjs pi-remote-core ffi a_shell_drives_the_core_through_the_ffi_bridge` and `node scripts/check-remote-core-portable.mjs` still pass. Then run `node scripts/check-rust.mjs` (format, clippy with warnings denied, tests).

## 3. Build: bindings, Xcode project and the script

- [x] 3.1 Add `crates/pi-remote-core/boltffi.toml` and `src/bin/codegen.rs` with its `[[bin]]` entry per design.md Decision 1. Add `/apps/ios/generated/` and `/apps/ios/*.xcodeproj/` to `.gitignore`.
- [x] 3.2 Write `apps/ios/project.yml` per design.md Decision 1, with the four guardrail settings in the project-level `settings.base`. Write a minimal `apps/ios/Pi/PiApp.swift` that shows the banner title with `Text(verbatim:)`, so the project builds.
- [x] 3.3 Write `apps/ios/scripts/ios.mjs` with `buildApp`, `build` and `test` per design.md Decision 1. Sign to run locally (`CODE_SIGN_IDENTITY=-`), never `CODE_SIGNING_ALLOWED=NO`, because the Keychain then fails with -34018. Create a new simulator per `test` run, and delete it in a `finally` path that also runs on failure and on SIGINT.
- [x] 3.4 Verify: `node apps/ios/scripts/ios.mjs build` passes. Temporarily remove `NSCameraUsageDescription` from `project.yml`, see the command fail, then put it back.
- [x] 3.5 Add `guardrails` to `ios.mjs` per design.md Decision 2. Verify: `node apps/ios/scripts/ios.mjs guardrails` passes. Then temporarily set `SWIFT_TREAT_WARNINGS_AS_ERRORS: NO` in `project.yml` and see it fail; put it back. Temporarily disable the warning-line rule in `buildApp` and see the XCTest probe fail the check; put it back.
- [x] 3.6 Write `apps/ios/README.md`: the tools needed (Xcode, xcodegen, rustup), the three commands with their options, the guardrails and the rule that UI test classes are `@MainActor`, and where the output goes. Add `apps/ios/` to the repository layout table in `docs/remote-architecture.md`.

## 4. Swift shell and screens

- [x] 4.1 Write `apps/ios/Pi/Shell/CoreShell.swift`, `Keychain.swift`, `Sockets.swift` and `NetworkReporter.swift` per design.md Decision 5. Finish `PiApp.swift` with the start, foreground and network reports, and add the debug-only "Simulate network change" button of design.md Decision 6.
- [x] 4.2 Write the screens of design.md Decision 6 with the accessibility identifiers of its table: `RootView`, `BannerBar`, `PairView`, `ScannerSheet`, `ThreadListView`, `ThreadScreen`, `MessageView`, `ToolGroupView` and `ComposerBar`. Swift holds no business logic. It only draws the view model and sends events. Show every string from the view model with `Text(verbatim:)`.
- [x] 4.3 Write `apps/ios/PiUITests/Support.swift` and `PairingTests.swift` with `testPasteAndScanFeedPairing`. Launch with `app.launchEnvironment["PI_TEST_SCAN_RESULT"]` for the scan part. Verify: `node apps/ios/scripts/ios.mjs test --only PiUITests/PairingTests/testPasteAndScanFeedPairing` passes.
- [x] 4.4 Write `apps/ios/PiUITests/DemoTests.swift` with `testThreadListGroupsByProject`, `testOpenThreadStreamsAndLoadsOlder`, `testToolCallsFold` and `testComposerSendsSteersQueuesAndStops`, exactly as their scenarios say and per design.md Decision 7. Compare frames instead of asking `isHittable` of an element off screen. Verify: each passes with `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/<test name>`, and `node apps/ios/scripts/ios.mjs test` passes as a whole.

## 5. End-to-end test against a real desktop

- [x] 5.1 Move `turnOn` from `apps/desktop/tests/core/remote-api.spec.ts` to `apps/desktop/tests/helpers/remote-bridge.ts` as `turnOnPhoneAccess(window)`, and import it in `remote-api.spec.ts`. Verify: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remote-api.spec.ts -g "a paired phone gets the thread list and live numbered changes"` still passes.
- [x] 5.2 Write `apps/ios/PiUITests/DesktopE2ETests.swift` with `testPairsFollowsAndReconnects` per design.md Decision 7, including the network-change step through the debug seam. While writing it, temporarily make `pathUpdated()` skip every update, see the step fail, then restore it.
- [x] 5.3 Write `apps/desktop/tests/production/ios-app.spec.ts` with "the simulator app pairs, follows a thread and reconnects" per design.md Decision 8. Verify: its scenario's check passes.
- [x] 5.4 Run `pnpm check` (format, lint, architecture, typecheck and baseline tests), `node scripts/check-rust.mjs` and `node apps/ios/scripts/ios.mjs guardrails`, and fix what fails.

## Review fix round 1

Read design.md, section "Review fix round 1", first. For each task, write or change the test first and see it fail against the current code, then fix. Commit the spec, design and tasks edits of this round together with R1.4.

- [x] R1.1 (rule 4, security) Randomness fails closed.
  - Add `empty_random: bool` to the test `Shell` in `crates/pi-remote-core/tests/common/mod.rs` (default false). When it is set, the shell resolves every random request with an empty `Vec`.
  - Add `empty_random_results_fail_closed` to `crates/pi-remote-core/tests/pairing.rs`, with two parts:
    - A started core with `empty_random` set gets `Pair` with a valid code. Assert the state is unpaired and that no connect was requested.
    - A core from `paired_online` sets `empty_random`, then gets `offline` and `online` presence. Assert that no binary frame was sent after that point, that the socket was closed, and that the state is reconnecting with attempt 1.
  - It passes on the current core: it pins the rule that the shell fix relies on.
  - Add `apps/ios/Pi/Shell/SecureRandom.swift` and change `CoreShell.perform` per design.md R1.
  - Add `PairingTests.testFailedRandomnessDoesNotPair`:
    - Launch with `app.launchEnvironment["PI_TEST_RANDOM_FAILS"] = "1"` and wait for the banner "Not paired".
    - Type the valid payload `PIR:AEDQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOCIJBEEQSCIJBEEQSCIJBEEQSCIGOJXW63JNGEIHO4Z2F4XTCMRXFYYC4MBOGE5DS` (relay `ws://127.0.0.1:9`, room `room-1`) into `pairing-code` and tap Pair.
    - Poll `banner-title` every 0.1 s for 3 s, and fail as soon as it is not "Not paired".
    - Then assert that `pairing-code` exists.
  - Before the fix, the shell ignores the failed status and sends 32 zero bytes, so the core connects and the banner shows "Connecting". See that with the `SecureRandom` seam in place and the status check left out, then add the check.
  - Verify:
    - `node scripts/check-cargo-test.mjs pi-remote-core pairing empty_random_results_fail_closed`
    - `node apps/ios/scripts/ios.mjs test --only PiUITests/PairingTests/testFailedRandomnessDoesNotPair`
    - `node apps/ios/scripts/ios.mjs guardrails`
- [x] R1.2 (rule 1) A simulator that is not deleted fails `ios.mjs test`.
  - Write `apps/ios/scripts/ios.test.mjs` with the fake tools and the four cases of design.md R3. See the case "pass with `FAKE_DELETE_STATUS=1`" fail.
  - Change `cleanup` and `test()` per design.md R2.
  - Add the file to `test:guards` in the root `package.json`.
  - Verify: `node --test apps/ios/scripts/ios.test.mjs`.
- [x] R1.3 (rule 1) The watchdog never reports a failing xcodebuild as a pass.
  - See the case `fail-after-term` in `ios.test.mjs` fail.
  - Change `run()` and `test()` per design.md R3, and read the delay from `PI_IOS_FINISH_MS`.
  - Verify: `node --test apps/ios/scripts/ios.test.mjs` passes all four cases.
  - Then run `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testThreadListGroupsByProject` on the real simulator and expect exit 0.
- [x] R1.4 (rule 3) The composer check tells Steer from Queue.
  - Rewrite `DemoTests.testComposerSendsSteersQueuesAndStops` to the reworded scenario in `specs/ios-app/spec.md`.
  - See it fail against the current demo, where "Then Y" shows at once.
  - Change `crates/pi-remote-core/src/demo.rs` per design.md R4.
  - Verify:
    - `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testComposerSendsSteersQueuesAndStops` passes.
    - In a scratch change, swap the `.steer` and `.queue` events in `apps/ios/Pi/Views/ComposerBar.swift`, see the test fail, then revert.
    - `node scripts/check-cargo-test.mjs pi-remote-core demo demo_host_simulates_a_desktop_inside_the_core` still passes.
    - `node scripts/check-rust.mjs` passes.

Refuted findings: none.

## Review fix round 2

Read design.md, section "Review fix round 2", first.

- [x] R2.1 (rule 1) Only the watchdog's own SIGTERM counts as stuck.
  - Add the modes `abort-after-term` and `abort` to the fake `xcodebuild` in `apps/ios/scripts/ios.test.mjs`, with one case each that expects a non-zero exit, per design.md R2-1.
  - See `abort-after-term` fail against the current `ios.mjs`.
  - Change `run()` in `apps/ios/scripts/ios.mjs` per design.md R2-1.
  - Verify: `node --test apps/ios/scripts/ios.test.mjs` passes all six cases.
  - Commit this round's design and tasks edits with the fix.

Refuted findings: none.
