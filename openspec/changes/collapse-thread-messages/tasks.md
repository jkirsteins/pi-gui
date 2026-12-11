# Tasks

Read `design.md` first. It names every file, function, signature and test id. Write each test first and see it fail, then make it pass. Commit and push after each scenario that passes. Run `pnpm install` once in the worktree before the first desktop test.

Title each test exactly as the `--grep` or `-g` text of its scenario's "Verified by" line.

## 1. The header and its summary

- [ ] 1.1 Rename the functions and types in `apps/desktop/contracts/thread-message.ts` and every import (design D1). Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-message.spec.ts` and see it pass.
- [ ] 1.2 Write "the row summary names the sender and the first line" in `apps/desktop/tests/unit/thread-message.spec.ts` (design "Test details"). See it fail. Add `WORKER_RUN_ENDED_PREFIX`, `ThreadMessageSummary` and `summarizeThreadMessage`, and use the prefix in `child-completion-notice.ts` (design D1). Verify the scenario's command passes, and `apps/desktop/tests/unit/child-completion-notice.spec.ts` still passes.

## 2. Delivery

- [ ] 2.1 Write "a parent and its child message each other with the origin header" in `apps/desktop/tests/core/same-project-thread-messages.spec.ts`. Delete "a message within the caller's own worktree is unchanged" from that file. See the new test fail. Implement design D2. Verify the scenario's command passes, and `pnpm --filter @pi-gui/desktop run test:core:shell-commands -g "agent message starting with bang is refused"` passes.
- [ ] 2.2 Write "the notice starts with the worker's origin header" in `apps/desktop/tests/core/child-completion-notice.spec.ts`, and change `notices()` there (design "Test details"). See the new test fail. Implement design D3. Verify the scenario's command passes.

## 3. Timeline row

- [ ] 3.1 Write "a message from another thread is a collapsed row, not a user bubble". See it fail. Implement design D4 and D6. Verify the scenario's command passes.
- [ ] 3.2 Write "clicking the row shows the full message as markdown". See it fail. Implement the expand state of design D5. Verify the scenario's command passes.
- [ ] 3.3 Write "the sender in the expanded card opens the sending thread while it exists". See it fail. Implement the thread opening of design D5. Verify the scenario's command passes.

## 4. Queued list

- [ ] 4.1 Write "a queued message from another thread shows one muted line". See it fail. Implement design D7. Verify the scenario's command passes.

## 5. Existing tests and checks

- [ ] 5.1 Update the existing tests listed in design "Test details" ("Existing tests that change"). Run each named core file with `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/<file>.spec.ts`, and run the whole of `same-project-thread-messages.spec.ts`, `cross-project-thread-messages.spec.ts` and `child-completion-notice.spec.ts`. Fix only matchers; do not change what a test proves.
- [ ] 5.2 Run `pnpm check` and fix what fails. Run every "Verified by" command of the change once more and report each result.
- [ ] 5.3 Open the app with a lead thread and a worker (`create_child_thread`), and look at the lead's timeline: the worker's report and the "Worker run ended" notice are collapsed rows, a click expands them, and the user's own messages are still bubbles. Take a screenshot of the collapsed and the expanded state and attach both to the pull request.
