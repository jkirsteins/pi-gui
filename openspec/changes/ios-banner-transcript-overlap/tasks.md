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
