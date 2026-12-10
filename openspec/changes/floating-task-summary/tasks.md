# Tasks

Read `design.md` first. It names every file, function and test helper. Write each scenario's test first, see it fail, then make it pass. Commit and push after each passing scenario; open a draft pull request against `jk` at the first push.

## 1. Task base and changed files in main

- [ ] 1.1 Write `apps/desktop/tests/unit/task-base.spec.ts` with the test "the base follows the lifecycle base and prefers the remote branch" (Design 8), then add `apps/desktop/electron/workbench/task-base.ts` with `taskBaseRef(checkoutPath)` (Design 4). Done when `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-base.spec.ts --grep "the base follows the lifecycle base and prefers the remote branch"` passes. Commit this together with the change folder `openspec/changes/floating-task-summary/`.
- [ ] 1.2 Add the `getTaskChanges` request (Design 5): types and decoder in `apps/desktop/contracts/review.ts`, channel and `PiDesktopApi` method in `apps/desktop/contracts/ipc.ts`, `electron/preload.ts`, `ReviewOwner.getTaskChanges` in `electron/workbench/review-owner.ts`, registration in `electron/ipc/review-requests.ts`. Done when `pnpm typecheck` passes.

## 2. The card

- [ ] 2.1 Add `TaskSummaryIcon` to `apps/desktop/src/ui/icons.tsx`, `src/features/task-summary/task-summary-model.ts`, `src/features/task-summary/task-summary.tsx` and `src/styles/task-summary.css` (Design 1, 2, 3, 6, 7), and render the button as the first child of `<Topbar>` in `src/app/App.tsx`, passing the snapshot, selected workspace, worktree, root workspace, selected session, transcript, `api` and `workbench`. Done when `pnpm typecheck` and `pnpm lint` pass.
- [ ] 2.2 Add the script `test:core:task-summary` to `apps/desktop/package.json` (Design 8) and create `apps/desktop/tests/core/task-summary.spec.ts` with a shared screenshot helper that deletes, writes and checks a PNG under `<repository root>/.artifacts/task-summary/`.

## 3. Scenarios

- [ ] 3.1 Test "a plain thread shows its environment and chat only". The test opens the card with the button, closes it with a second click on the button, then reopens it and closes it with Escape, then reopens it and closes it with a click on the transcript. After every step it checks that the card is visible or gone and that the button's `aria-expanded` is `"true"` or `"false"` to match. Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a plain thread shows its environment and chat only"` passes and wrote `plain-thread-light.png` and `plain-thread-dark.png`.
- [ ] 3.2 Test "cost, subscription and turns". Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "cost, subscription and turns"` passes.
- [ ] 3.3 Test "a task lead shows its task, stage and pull requests". Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a task lead shows its task, stage and pull requests"` passes and wrote `task-thread-light.png` and `task-thread-dark.png`.
- [ ] 3.4 Test "a worker shows its lead's task facts". Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a worker shows its lead's task facts"` passes.
- [ ] 3.5 Test "unknown and none look different". Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "unknown and none look different"` passes and wrote `pull-requests-none.png` and `pull-requests-unknown.png`.
- [ ] 3.6 Test "files changed match the changes tool". Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "files changed match the changes tool"` passes.

## 4. Verification and pull request

- [ ] 4.1 Run the whole spec once: `pnpm --filter @pi-gui/desktop run test:core:task-summary`, then `pnpm check` from the repository root. Done when both exit 0. Report the commands and results.
- [ ] 4.2 Look at each of the six PNGs in `.artifacts/task-summary/` yourself (read the image files). Check that the card is open, under the topbar button, not clipped, readable in both appearances, and that "Unknown" and "No pull request" look different. Fix the styles and rerun 4.1 if not.
- [ ] 4.3 Copy the six PNGs from `.artifacts/task-summary/` to `openspec/changes/floating-task-summary/screenshots/` with the same names, commit and push them. In the pull request description add a "Screenshots" section with one image per file, written as `![<file name>](https://github.com/<owner>/<repo>/blob/<branch>/openspec/changes/floating-task-summary/screenshots/<file>?raw=true)` (the form PR #10 uses), using the repository `gh repo set-default --view` prints and this task's branch. Done when `gh pr view --json body -q .body | grep -c 'floating-task-summary/screenshots/.*png?raw=true'` prints 6.
