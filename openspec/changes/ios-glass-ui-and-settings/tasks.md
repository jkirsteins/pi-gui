Work already pushed on PR #260 (up to 9bfef7df8) stays where a task below is ticked. Tasks marked "Redo" replace work that relied on the demo.

## 0. Base

- [x] 0.1 Merge `origin/jk` into the branch (no rebase). `jk` retired the demo (88607fd07): it deletes `crates/pi-remote-core/src/demo.rs`, `ConnectionView::Demo`, `Event::StartDemo`, every `DemoTests*.swift`, `BannerLayoutTests.swift`, `launchDemo`, "Try demo" and the seams `PI_TEST_COMPOSER` and `PI_TEST_NEW_THREAD`. Resolve conflicts by taking `jk`'s deletions and keeping this branch's new code. In particular: drop the demo branch from `unpair()` (design decision 8), drop `.demo` from `SettingsView` and `RootView`, keep jk's `LayoutTests` walk and add to it in task 5.4, keep jk's `PushKey` without `connection`, and keep jk's `ThreadScreen` without the `PI_TEST_COMPOSER` seam. Run `cargo test -p pi-remote-core`, `node apps/ios/scripts/ios.mjs build` and `pnpm check:ios`. All pass. Commit the merge and push.

## 1. iOS 26 (design decision 1)

- [x] 1.1 Write `apps/ios/scripts/glass-ui.test.mjs` with the test "deployment target: every target and the core build need iOS 26".
- [x] 1.2 Set the deployment targets to "26.0" and `IPHONEOS_DEPLOYMENT_TARGET: "26.0"` in `generateCore`. Commit and push, draft pull request.

## 2. Core: Unpair and the protocol fields (design decision 8)

- [x] 2.1 Write `crates/pi-remote-core/tests/settings.rs` and the protocol test.
- [x] 2.2 Add `Event::Unpair`, `unpair()`, `protocol_versions` and `session_version`.
- [x] 2.3 Redo: after the merge, rename the unpair test to `unpair_forgets_the_pairing_and_stops_reconnecting` and delete its demo case (StartDemo, the demo asserts). Delete the demo branch of `unpair()` and the "or left the demo" from the doc comment of `Event::Unpair`. Run `cargo test -p pi-remote-core --test settings unpair`, `cargo test -p pi-remote-core --test settings protocol` and `pnpm check:rust`. All pass. Commit and push.

## 3. The tab bar, the Backlog tab and the headers (design decisions 2, 3, 4)

- [x] 3.1 Rewrite the "root view" test in `apps/ios/scripts/ipad-layout.test.mjs` for the new source.
- [x] 3.3 Add `--ipad` to `ios.mjs` and the test "ipad runs on the worktree ipad simulator".
- [x] 3.4 Rewrite `RootView`, move `BacklogSheet.swift` to `BacklogTab.swift`, change `ThreadListView`, add `ThreadIndicatorView.markLabel` and the thread screen subtitle.
- [x] 3.2 Redo `apps/ios/PiUITests/GlassTests.swift` without the demo. Delete `launchDemo`, `threadRow`, `openThread`, `testTabsSwitchAndHideInAThread`, `testHeadersShowTheStatus` and `testListBannerShowsOnlyWhenNotOnline`. Add `launchUnreachable(_ app: XCUIApplication)` to `Support.swift` (`@MainActor`): read `pairing` from `Fixtures/sealed-notice.json` in the test bundle as `PairingTests` does, set `PI_TEST_SEAMS=1` and `PI_TEST_LEGACY_PAIRING`, launch, and wait up to 20 seconds for `banner-title` to start with "Connecting" or "Reconnecting". Write `testTabsWhileTheDesktopIsUnreachable`, `testHeaderWhileTheDesktopIsUnreachable` and `testTabsAndSplitOnIPad`, step by step as their scenarios say. On iPad find the tabs with `app.element("tab-threads")` and `app.element("tab-settings")`, and set `XCUIDevice.shared.orientation = .landscapeLeft` before the launch. Mark every helper that touches XCUI and is not inside a `@MainActor` class `@MainActor` (design decision 11).
- [x] 3.5 Redo: delete the `PI_TEST_BACKLOG` and `PI_TEST_BANNER` seams from `RootView` (design decisions 2 and 4); the list banner rule reads `core.view.connection` and `core.view.banner` directly. Keep `waitForStatus` in `Support.swift` and its use in `DesktopE2ETests.testPairsFollowsAndReconnects` for the two "Online" waits on the list.
- [x] 3.6 Run `testTabsWhileTheDesktopIsUnreachable`, `testHeaderWhileTheDesktopIsUnreachable`, `testTabsAndSplitOnIPad` (with `--ipad`), both `ipad-layout.test.mjs` patterns, `node --test apps/ios/scripts/ios.test.mjs` and `pnpm check:ios`. All pass. Commit and push.

## 4. Transcript under the header, glass composer and bubble (design decisions 5 and 6)

- [x] 4.1 Redo: `BannerLayoutTests.swift` is deleted on `jk`; do not restore it. Its checks move into the e2e test of task 6.
- [x] 4.2 Add the "glass source" test to `glass-ui.test.mjs` as its scenario says, now with `.toolbar(.hidden, for: .tabBar)` in `RootView.swift`, and `.safeAreaInset(edge: .top`, `.safeAreaInset(edge: .bottom` and `.navigationSubtitle(` with `markLabel` in `ThreadScreen.swift`. Add the large-title and task-ID checks of the scenario: in `RootView.swift`, for each `.navigationTitle("Threads")`, the next 6 lines hold `.navigationBarTitleDisplayMode(.large)` and not `.inline`, and each `ThreadListView(` call matches `/ThreadListView\([^)]*\)\s*\{\s*tab = \.backlog\s*\}/`; in `ThreadListView.swift`, `/\.openBacklogTask\([^)]*\)\)\s*showBacklog\(\)/` matches. Use a function that returns the missing strings and a self-check that removing one string reports it.
- [x] 4.3 Finish `ThreadScreen` (generic header, the two safe-area insets), the glass `ComposerBar` and the `MessageView` bubble as in decisions 5 and 6, on top of jk's `ThreadScreen`.
- [x] 4.4 Add `bottomChrome` and the system bar rule to `LayoutProbe.swift` as decision 5 says: `Leaf.bar`, counted for `.navigationBar` and `.tabBar` ancestors, and no overlap check between two leaves with the same non-nil `bar`.
- [x] 4.5 Run the "glass source" test, `node apps/ios/scripts/ios.mjs build` and `pnpm check:ios`. All pass. Commit and push.

## 5. Settings and the git stamp (design decisions 7 and 9)

- [x] 5.1 Write `apps/ios/PiUITests/SettingsTests.swift` with `testSettingsShowTheState` and `testUnpairAsksAndShowsPairing`, step by step as their scenarios say, launched with `launchUnreachable`. For the git value match `^[0-9a-f]{7}$`. For "right of its title", compare the control's `frame.minX` with `settings-<name>-title`'s `frame.maxX`. For Settings, wait with `XCUIApplication(bundleIdentifier: "com.apple.Preferences").wait(for: .runningForeground, timeout: 15)`. For the relaunch, `app.terminate()`, remove `PI_TEST_LEGACY_PAIRING` from `launchEnvironment`, and launch. For "no tab bar", assert `app.tabBars.firstMatch` does not exist. Run them and see them fail.
- [x] 5.2 Add `writeBuildInfo()`, the `configFiles` and `PiGitCommit` in `project.yml`, and the `PiGitCommit` check in `build()` as in decision 9. Write the same file into the temporary copies of the `device family` test and of `guardrails`.
- [x] 5.3 Write `SettingsView.swift` as in decision 7, with no demo row, and wire it into the Settings tab.
- [x] 5.4 Extend `walkScreens` in `LayoutTests.swift` after jk's pairing walk: terminate, `launchUnreachable`, visit the thread list (`Screen.threadList`, `bottomChrome: app.tabBars.firstMatch`), tap "Settings" and visit it (`Screen.settings`, same shelter). In `tooSmall`, check every button of the page and of `app.tabBars` on `.threadList` and `.settings`.
- [x] 5.5 Run both `SettingsTests`, both `LayoutTests` commands, `node apps/ios/scripts/ios.mjs build`, `node --test --test-name-pattern "device family" apps/ios/scripts/ipad-layout.test.mjs`, `node apps/ios/scripts/ios.mjs guardrails` and `pnpm check:ios`. All pass. Commit and push.

## 6. The online e2e test (design decision 11)

- [x] 6.1 Write `DesktopE2ETests.testGlassShell` in `apps/ios/PiUITests/DesktopE2ETests.swift`, step by step as the scenario "The simulator app shows the glass shell of a paired desktop" says. Read the payload as `testPairsFollowsAndReconnects` does, launch with `PI_TEST_SEAMS=1`, pair, and use `waitForStatus("Online", timeout: 180)` before checking that `app.otherElements["banner"]` does not exist. Find the search field with `app.searchFields["Search tasks"]`. Swipe the New thread sheet down from its navigation bar. Find the transcript with `app.scrollViews["transcript"]`; the user's first message is `message-0`.
- [x] 6.2 Add the Playwright test "the simulator app shows the glass shell of a paired desktop" to `apps/desktop/tests/production/ios-app.spec.ts`. Copy the setup of "the simulator app pairs, follows a thread and reconnects" up to the Allow click, run `PiUITests/DesktopE2ETests/testGlassShell` with `PI_E2E_PAYLOAD`, wait up to 300 seconds for its exit, and fail with the last 4000 characters of its output unless the code is 0.
- [x] 6.3 Run the scenario's command and the command of "The app pairs with and follows a real desktop through a local relay". Both pass. Commit and push.

## 7. Close

- [ ] 7.1 Run `node apps/ios/scripts/ios.mjs test` (the full UI suite on iPhone) and every `Verified by` command of this change once more. Review the diff for leftovers (the old toolbar code, the old banner `VStack`, demo words, unused `Theme` values) and simplify. Push.
