# Tasks

Write each test first and see it fail before the code that makes it pass. Every test name below is the one in its scenario's `Verified by` line. Decisions are in design.md, numbered. Commit and push after each section whose checks pass.

## 1. Core: status mark and stage badge

- [ ] 1.1 In `crates/pi-remote-core/tests/mirror.rs`, add `thread_rows_carry_the_sidebar_mark_and_stage_badge` with the ten threads of its scenario, using `paired_online`, `snapshot` and the existing `full_thread` helper. See it fail to compile.
- [ ] 1.2 Add `ThreadIndicatorView`, `StageToneView`, `StageBadgeView`, `ThreadRow.indicator`, and change `ThreadRow.stage` to `Option<StageBadgeView>` (decision 5). Fill them in `Mirror::projects_view`. Give every new type and field a doc comment (`missing_docs` is denied). Update the row assertions in `tests/mirror.rs`, `tests/demo.rs` and `tests/cards.rs` that read `stage`. See 1.1 pass.
- [ ] 1.3 Run `pnpm check:rust` and `node scripts/check-remote-core-portable.mjs`, and see them pass.

## 2. Theme

- [ ] 2.1 Add `apps/ios/scripts/theme.test.mjs` (decision 3) and add it to `test:guards` in the root `package.json`. See it fail (no theme file).
- [ ] 2.2 Add `apps/ios/Pi/Theme/Theme.swift` (decision 1). `project.yml` already takes every file under `Pi`.
- [ ] 2.3 Move `RootView`, `BannerBar`, `PairView`, `ScannerSheet` and `ThreadScreen` to the theme and its backgrounds (decision 2). In `ThreadScreen` change only the background, the banner inset and the theme; leave the transcript items, card bar and composer as they are. See 2.1 pass.

## 3. Back

- [ ] 3.1 In `apps/ios/PiUITests/DemoTests.swift`, add `testBackReturnsToTheThreadList` as its scenario says, with a `tapBack()` helper in `Support.swift` (decision 7). See it fail on the current layout: the banner covers Back.
- [ ] 3.2 Move the banner into each screen (decision 4). See 3.1 pass.
- [ ] 3.3 Remove `goBack()` from `Support.swift`. Use `tapBack()` in `testDemoApprovalIsReadAndAnswered` and in `DesktopE2ETests.testAnswersCards`.

## 4. Thread list as the desktop sidebar

- [ ] 4.1 In `DemoTests.swift`, replace `testThreadListGroupsByProject` with `testThreadListMirrorsTheSidebar` as its scenario says. Read rows and their parts by the identifiers of decision 6, and compare frames for the order and the left and right positions. See it fail.
- [ ] 4.2 Add `apps/ios/Pi/Views/ThreadRowView.swift` and rework `ThreadListView.swift` (decision 6). See 4.1 pass.
- [ ] 4.3 Update every test that reads a row's joined label: `testDemoApprovalIsReadAndAnswered` reads `thread-demo-2-mark`; `DesktopE2ETests.testAnswersCards` (the only end-to-end file that changes; `ios-app.spec.ts` does not) finds the row by its title part (identifier ending in `-title`, label "Alpha") and reads the mark part with the same thread id. Add the helper for this to `Support.swift`.

## 5. Layout matrix

- [ ] 5.1 Add the `layout` command to `apps/ios/scripts/ios.mjs` (decision 9), sharing the simulator code with `test`. Extend `apps/ios/scripts/ios.test.mjs` (fake `xcrun` and `xcodebuild`) with a test that `layout` creates the four simulators with the right device types, runs `simctl ui` with the right appearance and size for each, passes `TEST_RUNNER_PI_LAYOUT_APPEARANCE`, deletes all four, and exits 1 when one run fails. Document `layout` in `apps/ios/README.md`.
- [ ] 5.2 Add `apps/ios/PiUITests/LayoutProbe.swift` (decision 8) and `apps/ios/PiUITests/LayoutTests.swift` with `testScreensDoNotOverlapOrClip` and `testScreensPaintTheTheme` (decision 10). Run `node apps/ios/scripts/ios.mjs layout`.
- [ ] 5.3 Fix every overlap and clip the probe reports, in the in-scope files first. A fix in the composer, transcript or card views is only the layout change the probe needs; no new look. Run `layout` again until all four configurations pass both tests.

## 6. Screenshots

- [ ] 6.1 Add `apps/ios/PiUITests/ScreenshotTests.swift` (decision 11). Run `node apps/ios/scripts/ios.mjs layout --no-build --only PiUITests/ScreenshotTests/testCaptureScreens --env PI_SCREENSHOT_DIR=<absolute folder outside the worktree>`.
- [ ] 6.2 Put the screenshots in the pull request description next to the desktop references named in decision 11, and report their paths to the lead.

## 7. Checks

- [ ] 7.1 Run `node apps/ios/scripts/ios.mjs test` (all demo and pairing tests), `pnpm check:ios`, `node apps/ios/scripts/ios.mjs guardrails` and `pnpm test:guards`, and see them pass.
- [ ] 7.2 Run the end-to-end scenarios "the simulator app pairs, follows a thread and reconnects" and "the simulator app answers a card, loses a race to the desktop, and follows the needs-you mark" in `apps/desktop/tests/production/ios-app.spec.ts`, and see them pass.
- [ ] 7.3 Run `openspec validate ios-theme-layout-sidebar --strict`, and every scenario's `Verified by` command in this change, and see each pass.
