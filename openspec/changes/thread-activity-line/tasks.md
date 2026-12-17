# Tasks

Names, signatures, constants and file paths follow design.md "Decisions". Run `pnpm install` in the worktree first; it has no `node_modules`. Unit checks run with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-activity.spec.ts --grep "<name>"` from the worktree root.

## 1. Tests first

- [x] 1.1 Write `apps/desktop/tests/unit/thread-activity.spec.ts` with the five unit tests named in `specs/thread-activity-line/spec.md`. Use a fake clock built in the test file: `now()` returns a number the test advances, `setInterval` stores the callback, and an `advance(ms)` helper moves the clock and calls the stored callback once per full 15 seconds passed. The summary stub records each call's input and returns a promise the test controls. Await settled promises before checking a summary result. For "null, empty and rejected summaries keep the line", listen for `unhandledRejection` on `process` during the test and fail if it fires. Verify all five fail before section 2 exists.

## 2. Main process

- [x] 2.1 Add `ThreadActivity` and `SessionRecord.activity` to `apps/desktop/contracts/desktop-state.ts`.
- [x] 2.2 Add `apps/desktop/electron/conversation/thread-activity.ts` with `ACTIVITY_MAX_CHARS`, `oneActivityLine`, `activityFromTranscript` and `activityExcerpt`. Verify "activity text comes from the newest output" passes.
- [x] 2.3 Add `apps/desktop/electron/conversation/thread-activity-owner.ts` with `ThreadActivityOwner`. Verify the other four unit tests pass.
- [x] 2.4 Write `packages/pi-sdk-driver/test/thread-activity-summarizer.test.mts` with the test "the summary goes to a fallback model with the recent output". Copy the local fake model server, `createAgentDir` and the environment setup from `packages/pi-sdk-driver/test/prompt-refiner.test.mts`. Import from `../dist/thread-activity-summarizer.js`. Check every item in the scenario's THEN. Verify it fails, then add `packages/pi-sdk-driver/src/thread-activity-summarizer.ts` with `summarizeThreadActivity`, export it from `packages/pi-sdk-driver/src/index.ts`, and verify it passes.
- [x] 2.5 Wire the owner into `apps/desktop/electron/application/app-store.ts`: constructor option `summarizeThreadActivityOverride`, the event calls in `handleSessionEvent`, `withThreadActivity` in `emit()`, the public `tickThreadActivity()`, and disposal.

## 3. Sidebar

- [x] 3.1 Render `.session-row__activity` in `SessionRow` in `apps/desktop/src/features/threads/sidebar.tsx` and add its CSS in `apps/desktop/src/styles/sidebar.css`.

## 4. Electron check

- [x] 4.1 Add the test hooks `setThreadActivitySummary` and `tickThreadActivity` in `apps/desktop/electron/main.ts`, pass the override into the app store, and add helper functions for both in `apps/desktop/tests/helpers/electron-app.ts`.
- [x] 4.2 Add the script `"test:core:thread-activity-line": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/thread-activity-line.spec.ts"` to `apps/desktop/package.json`.
- [x] 4.3 Write `apps/desktop/tests/core/thread-activity-line.spec.ts` with the test "sidebar shows the activity line next to the roll-up subtitle". Seed two text sessions with `seedNamedTextSessionFixture`. Before launch, write `workflows.json` in the user data dir with `writeWorkflowsFile` format (`version: WORKFLOWS_FILE_VERSION`) holding one workflow whose `workspaceId` and `sessionId` are the first session's, with one waiting node, so its row shows a roll-up subtitle. If the app does not accept the seeded file, build the workflow with the flow `setupProgress` uses in `apps/desktop/tests/core/epic-workflow.spec.ts`. Make the workflow thread run with `emitTestSessionEvent` (`sessionUpdated`, status "running", as `setChildStatus` does in `sidebar-child-activity.spec.ts`), add the assistant text with `assistantDelta` and `assistantMessageEnded`, call the tick hook, set the summary stub, then emit `runCompleted`. Check every item in the scenario's THEN. Verify it passes with `pnpm --filter @pi-gui/desktop run test:core:thread-activity-line --grep "sidebar shows the activity line next to the roll-up subtitle"`.

## 5. Integration

- [x] 5.1 Run `pnpm check` and fix what fails.
- [x] 5.2 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts apps/desktop/tests/unit/workflow-progress.spec.ts` and `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity` and verify they still pass.
- [x] 5.3 Run `openspec validate thread-activity-line --strict` and verify it passes.
