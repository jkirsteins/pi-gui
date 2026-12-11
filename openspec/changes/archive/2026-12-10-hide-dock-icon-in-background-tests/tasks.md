# Tasks

Read `design.md` first. Write each test first and see it fail, then make it pass. Commit and push after each scenario that passes. Run `pnpm install` once in the worktree before the first test. The tests need macOS to run; on other platforms they skip.

Title each test exactly as the `-g` text of its scenario's "Verified by" line (the foreground case titles start with `keeps the dock icon when PI_APP_TEST_MODE is `).

## 1. Background runs hide the Dock icon

- [x] 1.1 In `apps/desktop/tests/core/app-lifecycle.spec.ts`, add the `macOS dock icon` describe block and the test "hides the dock icon in background test mode" from design Decision 2. Run the scenario's command and see it fail.
- [x] 1.2 Add the test hook from design Decision 1b to `apps/desktop/electron/main.ts`. Run the scenario's command and see it still fail (`atReady` is true).
- [x] 1.3 Add the line from design Decision 1 to `apps/desktop/electron/main.ts`. Run the scenario's command and see it pass.

## 2. Other runs keep the Dock icon

- [x] 2.1 In the same describe block, add the tests "keeps the dock icon when PI_APP_TEST_MODE is foreground", "... is unset" and "... is invalid" from design Decision 2. Run the scenario's command and see all three pass.
- [x] 2.2 Run the whole file: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/app-lifecycle.spec.ts`. Then run `pnpm check`.
