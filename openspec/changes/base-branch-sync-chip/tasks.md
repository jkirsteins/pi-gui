# Tasks

Read `design.md` first. It names every file, function, name and string. Run `pnpm install` once in the worktree before the first check. Write each test first, see it fail, then make it pass. Commit and push after each scenario that passes.

## 1. Main process: base, fetch and counts

- [x] 1.1 Create `apps/desktop/tests/unit/base-branch-sync.spec.ts` with the repo helpers of design Decision 6 and the test "counts for a pinned base that is not checked out". Then create `apps/desktop/electron/platform/files/base-branch-sync.ts` with `readProjectBase` and `readBaseSync` (design Decision 1). Verify the scenario's command passes.
- [x] 1.2 Write the test "no status where there is nothing to compare". Verify the scenario's command passes.
- [x] 1.3 Write the test "a fetch updates the counts and the fetch time". Add `fetchBase` and the fetch time map to `base-branch-sync.ts` (design Decision 1). Verify the scenario's command passes.
- [x] 1.4 Write the test "a hung or unauthorised fetch fails fast with a message". Verify the scenario's command passes.
- [x] 1.5 In `apps/desktop/tests/unit/workflow-runner.spec.ts` write the test "a hung remote fails the subtask instead of hanging" (design Decision 6). See it fail. Then, in `apps/desktop/electron/workflows/app-store-workflows.ts`, add the optional `fetchTimeoutMs` argument to `createWorkflowOwner`, delete the private `fetchBase`, import `fetchBase` and `readProjectBase` from `../platform/files/base-branch-sync`, and make `baseOf` use `readProjectBase` (design Decision 1). Verify with `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/runtime-bridges.spec.ts apps/desktop/tests/unit/workflow-archive.spec.ts apps/desktop/tests/unit/workflow-plan.spec.ts apps/desktop/tests/unit/workflow-runner.spec.ts apps/desktop/tests/unit/workflow-questions.spec.ts`. All must still pass.

## 2. IPC

- [x] 2.1 Add `BaseSyncStatus`, the `getBaseSync` channel and the `PiDesktopApi.getBaseSync` method to `apps/desktop/contracts/ipc.ts`; the preload entry in `apps/desktop/electron/preload.ts`; the handler and the capability in `apps/desktop/electron/ipc/register-desktop-ipc.ts`; and the capability wiring in `apps/desktop/electron/main.ts` (design Decision 2). Verify with `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/ipc-request-validation.spec.ts`.

## 3. Wording

- [x] 3.1 Create `apps/desktop/tests/unit/base-sync-text.spec.ts` with the test "the sentence for each state". Then create `apps/desktop/src/app/base-sync-text.ts` (design Decision 4). Verify the scenario's command passes.

## 4. The switch, the chip and the popover

- [x] 4.1 Create `apps/desktop/src/app/base-sync-preference.ts`, the Settings row, the i18n keys in `en.ts` and `zh-CN.ts`, and the search words (design Decision 3). Verify with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/i18n.spec.ts`.
- [x] 4.2 Create `apps/desktop/tests/core/base-sync-chip.spec.ts` with the repo helpers and the git shim of design Decision 6, and the test "with the switch off there is no chip and no sync git command". See it fail. Then add `ArrowDownIcon`, `apps/desktop/src/app/base-sync-chip.tsx`, the `Topbar` wiring and the styles in `apps/desktop/src/styles/topbar.css` (design Decision 5). Verify the scenario's command passes.
- [x] 4.3 Write the test "opening the popover fetches and shows the diverged state". Verify the scenario's command passes.
- [x] 4.4 Write the test "a failed refresh shows git's message and keeps the counts". Verify the scenario's command passes.

## 5. Sidebar quick answer bug fix

- [x] 5.1 Run the scenario command of "The sidebar quick answer follows the replacement card" and see it fail at the `data-request-id` check. In `sameEntry` in `apps/desktop/src/features/threads/thread-groups.ts`, add `a.quickAnswer === b.quickAnswer &&` right after the `a.awaitingAnswer === b.awaitingAnswer &&` line. `quickAnswerDialog` returns the dialog object itself, so identity comparison is correct. Verify the scenario's command passes, and that `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts` still passes.

## 6. Close out

- [x] 6.1 Run `pnpm --filter @pi-gui/desktop run typecheck`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/base-branch-sync.spec.ts apps/desktop/tests/unit/base-sync-text.spec.ts apps/desktop/tests/unit/i18n.spec.ts apps/desktop/tests/unit/thread-groups.spec.ts apps/desktop/tests/unit/workflow-runner.spec.ts`, and the core e2e files `apps/desktop/tests/core/base-sync-chip.spec.ts` and `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` with the runner command the scenarios use. All must pass.
