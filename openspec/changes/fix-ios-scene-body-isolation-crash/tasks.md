## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the code, names and file paths. Use them as written. Do not edit `apps/ios/Pi/Shell/PushNotifications.swift`, `apps/ios/Pi/Views/NewThreadSheet.swift`, `apps/ios/scripts/ios.mjs`, `apps/ios/project.yml` or `PiApp.init()`.

## 1. The object scan (Decision 5)

- [x] 1.1 Write `apps/ios/scripts/scene-isolation.test.mjs` as in Decision 5. Run `node apps/ios/scripts/ios.mjs build && node --test apps/ios/scripts/scene-isolation.test.mjs` on today's code. See it fail on assertion 2 with `closure #1 in PiApp.body.getter`.

## 2. The fix (Decisions 1 to 3)

- [x] 2.1 Add `apps/ios/Pi/PiWindow.swift` and change `PiApp` as in Decisions 1 and 2.
- [x] 2.2 Run the scenario "No closure in PiApp.body carries the main-actor runtime check" with its `Verified by` command. Commit and push.

## 3. The typing UI test (Decision 6)

- [x] 3.1 Write `apps/ios/PiUITests/DemoTests+TypingStress.swift` as in Decision 6. Run `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testNewThreadSheetTypingDoesNotCrash`. Commit and push.

## 4. Finish

- [x] 4.1 Run `node apps/ios/scripts/ios.mjs guardrails`, `pnpm check:ios` and `node apps/ios/scripts/ios.mjs test` (all UI tests except the desktop ones). Fix what this change broke.
- [x] 4.2 Run the foreground regression check: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/production/ios-app.spec.ts -g "the simulator app pairs, follows a thread and reconnects"`.
- [x] 4.3 Review the diff for unused code. Check that nothing adds `@preconcurrency`, `nonisolated(unsafe)`, `assumeIsolated` or a flag that turns off isolation checks. Commit and push.
