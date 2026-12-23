## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the exact code. Use it as written.
- [ ] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. Tests first

- [ ] 1.1 Add the accessibility identifier to `apps/ios/Pi/Views/BannerBar.swift` as in Decision 2.
- [ ] 1.2 Create `apps/ios/PiUITests/BannerLayoutTests.swift` as in Decision 3. Run `node apps/ios/scripts/ios.mjs test --only PiUITests/BannerLayoutTests/testFirstItemBelowBanner`. See it fail with "the transcript starts below the banner".

## 2. Fix

- [ ] 2.1 Change the thread screen's destination in `apps/ios/Pi/Views/RootView.swift` as in Decision 1. Leave the thread list and the pairing screen as they are.
- [x] 2.1a Add `.minTouchTarget()` to the "New thread" toolbar button in `apps/ios/Pi/Views/ThreadListView.swift` as in Decision 5.
- [ ] 2.2 Run the `Verified by` command of each scenario in `specs/ios-app/spec.md`: both `BannerLayoutTests` tests and the `LayoutTests` command of the modified requirement. Run each as its own `--only` command. Never run the whole `PiUITests` or `DesktopE2ETests`.
- [ ] 2.3 Run `pnpm check:ios`.

## Review fix round 1

- [x] R1.1 (accepted, blocking rule 3: the keyboard check missed a keyboard-open layout failure inside the review bar) The test opens the keyboard before six swipes down. The transcript closes the keyboard on scroll (`.scrollDismissesKeyboard`), so the keyboard can be closed when the test measures. The reviewer's mutant (`.scrollDismissesKeyboard(.immediately)` and the transcript moved 40 points up while its height is under 450) passed the old test. Fix only `apps/ios/PiUITests/BannerLayoutTests.swift`, in `assertFirstItemBelowBanner(keyboard:)`:
  1. Move the two lines `let transcript = app.scrollViews["transcript"]` and `for _ in 0..<6 { transcript.swipeDown() }` up, so they run right after `XCTAssertTrue(app.element("composer-field").waitForExistence(timeout: 10))` and before the `if keyboard { ... }` block that taps the composer field.
  2. Right before `let bottom = banner.frame.maxY`, add: `if keyboard { XCTAssertTrue(app.keyboards.firstMatch.exists, "the keyboard is open while measuring") }`
  3. Right before `let start = transcript.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.02))`, add: `if keyboard { XCTAssertTrue(app.keyboards.firstMatch.exists, "the keyboard is open when the drag starts") }`
     Change nothing else. Proof, from the designer's spike on the branch head: the new test passes on the real code, and fails on the reviewer's mutant with `("127.66666666666667") is less than ("167.16666666666666") - the transcript starts below the banner`. The old test passed on that mutant. Run `node apps/ios/scripts/ios.mjs test --only PiUITests/BannerLayoutTests/testFirstItemBelowBannerWithKeyboard`, then `node apps/ios/scripts/ios.mjs test --only PiUITests/BannerLayoutTests/testFirstItemBelowBanner`, then `pnpm check:ios`.
- [x] R1.2 Commit the designer's edit of `specs/ios-app/spec.md` (scenario "The first item sits below the banner with the keyboard open" reworded: scroll to the top first, then open the keyboard; measure and start the drag while it is open) in the same commit as R1.1. Its `Verified by` command stays the same.
