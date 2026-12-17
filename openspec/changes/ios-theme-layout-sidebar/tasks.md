# Tasks

The lean rewrite replaces the earlier plan. Much is already built; keep or delete as below. The simulator checks are only `node apps/ios/scripts/ios.mjs test`; use `--only` while working.

## 1. Delete what the contract no longer needs

- [ ] 1.1 Delete the `layout` command from `apps/ios/scripts/ios.mjs` (the matrix, `simctl ui`, `PI_LAYOUT_APPEARANCE`), its tests in `apps/ios/scripts/ios.test.mjs`, and its section in `apps/ios/README.md`. `test` without `--only` skips only `PiUITests/DesktopE2ETests` again, so it runs `LayoutTests`.
- [ ] 1.2 Delete `apps/ios/scripts/theme.test.mjs` and its entry in `test:guards` in the root `package.json`.
- [ ] 1.3 In `LayoutTests.swift`, delete `testScreensPaintTheTheme` and its pixel helper. The walk may keep the scanner; no check requires it.
- [ ] 1.4 Keep `ScreenshotTests.swift` (it skips without `PI_SCREENSHOT_DIR`); it is not a gate. Do not add the demo-5 thread.

## 2. Keep

- [ ] 2.1 Keep the core rows and their test, `Theme.swift` with the touch token, `ThemeTextField.swift`, the banner move, the row view, `LayoutProbe.swift`, `testScreensDoNotOverlapOrClip`, `testControlsAreBigEnoughToTap`, `testThreadListMirrorsTheSidebar`, `testBackReturnsToTheThreadList`, `tapBack()` and the `DesktopE2ETests` row update.

## 3. Checks

- [ ] 3.1 Run `node apps/ios/scripts/ios.mjs test`, `node scripts/check-cargo-test.mjs pi-remote-core mirror thread_rows_carry_the_sidebar_mark_and_stage_badge`, `pnpm check:ios`, `pnpm check:rust` and `pnpm test:guards`, and see them pass.
- [ ] 3.2 Run `openspec validate ios-theme-layout-sidebar --strict`. Put a few screenshots of the thread list, a thread screen and pairing in the pull request description.

## Review fix round 1

- [x] R1.1 Accepted, rule 2 (reachable regression). In `apps/ios/Pi/Views/ThreadScreen.swift`, the change added `@State private var position = ScrollPosition(edge: .bottom)`, `.scrollPosition($position)` and `.onChange(of: thread.items.suffix(2).map(\.key), initial: true) { position.scrollTo(edge: .bottom) }`. A new entry from the desktop changes the last two keys, so a reader scrolled up to older messages is thrown to the bottom. `jk` had only `.defaultScrollAnchor(.bottom)`, and transcript behaviour is out of scope. Fix: delete the `position` state, the `.scrollPosition($position)` modifier and the whole `.onChange(...)` block. Keep `.defaultScrollAnchor(.bottom)`. Keep the card bar and composer in the `VStack` below the `ScrollView`: scenario 3's probe forbids transcript content under the card bar and composer, which the old bottom `safeAreaInset` allowed. No new test: the fix removes code and restores `jk`'s scroll behaviour, and `testOpenThreadStreamsAndLoadsOlder` and `testStreamingReplyStaysInsideTheWindow` keep covering the streaming tail. Run `node apps/ios/scripts/ios.mjs test` and see it pass.
