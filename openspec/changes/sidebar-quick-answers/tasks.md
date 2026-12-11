# Tasks

Read `design.md` first. It names every file, function, name and command. Run `pnpm install` once in the worktree before the first check. Write each test first, see it fail, then make it pass. Commit and push after each scenario that passes.

## 1. The mark travels from the plugin to the app

- [x] 1.1 Add `quickAnswer?: boolean` to the `select` request in `packages/session-driver/src/types.ts`, and copy the mark in the `select` builder of `createExtensionUiContext` in `packages/pi-sdk-driver/src/session-supervisor.ts` (design Decision 1). Verify with `pnpm --filter @pi-gui/session-driver run typecheck`, `pnpm --filter @pi-gui/session-driver run build` and `pnpm --filter @pi-gui/pi-sdk-driver run build`.
- [x] 1.2 Pass `quickAnswer: true` on the merge card in `offerMerge` and on the archive card in `plugins/lifecycle/extensions/lifecycle.ts` (design Decision 1). Verify with `env -u PI_GUI_PROCESS_ROLE pnpm --dir plugins/lifecycle test`; the existing merge card and archive tests must still pass.

## 2. Which cards qualify

- [x] 2.1 In `apps/desktop/tests/unit/question-dialogs.spec.ts` write the test "only a lone marked two-option select is a quick answer" exactly as the scenario says. Then add `QuickAnswerDialog` and `quickAnswerDialog` to `apps/desktop/contracts/question-dialogs.ts` (design Decision 2). Verify the scenario's command passes.

## 3. The switch

- [x] 3.1 Add `apps/desktop/src/features/threads/quick-answers-preference.ts`, the Settings row, the i18n keys in `en.ts` and `zh-CN.ts`, and the search keywords (design Decision 6). Verify with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/i18n.spec.ts`.

## 4. The sidebar row

- [x] 4.1 Create `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` with the shared launcher of design Decision 7 and the test "merge from the sidebar sends merge-approved and closes the card". See it fail. Then add `quickAnswer` to `ThreadListEntry` and `buildThreadSidebarModel` (design Decision 3), the `QuickAnswer` component and the row wiring in `sidebar.tsx` (design Decision 4), and the styles (design Decision 5). Verify the scenario's command passes.
- [x] 4.2 Write the test "archive task from the sidebar archives the lead". Keep the New thread screen after an archive (design Decision 8). Verify the scenario's command passes, and that `archive.spec.ts`, `thread-hierarchy-archive.spec.ts` and `thread-archive-stops-work.spec.ts` still pass.
- [x] 4.3 Write the test "the quick answer is hidden for the open thread and in a collapsed folder". Make it pass with the `hideQuickAnswer` prop and the `activeView` check of design Decision 4. Verify the scenario's command passes.
- [x] 4.4 Write the test "with the switch off a pending merge card stays out of the sidebar". Verify the scenario's command passes.

## 5. Close out

- [x] 5.1 Run `pnpm --filter @pi-gui/desktop run typecheck`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts apps/desktop/tests/unit/question-dialogs.spec.ts`, and the core e2e files `apps/desktop/tests/core/merge-card.spec.ts`, `apps/desktop/tests/core/archive-finished-task.spec.ts`, `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` with the runner command the scenarios use. All must pass.
