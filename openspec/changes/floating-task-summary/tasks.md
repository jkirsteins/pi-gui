# Tasks

Read `design.md` first. It names every file, function and test helper. Write each scenario's test first, see it fail, then make it pass. Commit and push after each passing scenario; open a draft pull request against `jk` at the first push.

## 1. Task base and changed files in main

- [x] 1.1 Write `apps/desktop/tests/unit/task-base.spec.ts` with the test "the base follows the lifecycle base and prefers the remote branch" (Design 8), then add `apps/desktop/electron/workbench/task-base.ts` with `taskBaseRef(checkoutPath)` (Design 4). Done when `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-base.spec.ts --grep "the base follows the lifecycle base and prefers the remote branch"` passes. Commit this together with the change folder `openspec/changes/floating-task-summary/`.
- [x] 1.2 Add the `getTaskChanges` request (Design 5): types and decoder in `apps/desktop/contracts/review.ts`, channel and `PiDesktopApi` method in `apps/desktop/contracts/ipc.ts`, `electron/preload.ts`, `ReviewOwner.getTaskChanges` in `electron/workbench/review-owner.ts`, registration in `electron/ipc/review-requests.ts`. Done when `pnpm typecheck` passes.

## 2. The card

- [x] 2.1 Add `TaskSummaryIcon` to `apps/desktop/src/ui/icons.tsx`, `src/features/task-summary/task-summary-model.ts`, `src/features/task-summary/task-summary.tsx` and `src/styles/task-summary.css` (Design 1, 2, 3, 6, 7), and render the button as the first child of `<Topbar>` in `src/app/App.tsx`, passing the snapshot, selected workspace, worktree, root workspace, selected session, transcript, `api` and `workbench`. Done when `pnpm typecheck` and `pnpm lint` pass.
- [x] 2.2 Add the script `test:core:task-summary` to `apps/desktop/package.json` (Design 8) and create `apps/desktop/tests/core/task-summary.spec.ts` with a shared screenshot helper that deletes, writes and checks a PNG under `<repository root>/.artifacts/task-summary/`.

## 3. Scenarios

- [x] 3.1 Test "a plain thread shows its environment and chat only". The test opens the card with the button, closes it with a second click on the button, then reopens it and closes it with Escape, then reopens it and closes it with a click on the transcript. After every step it checks that the card is visible or gone and that the button's `aria-expanded` is `"true"` or `"false"` to match. Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a plain thread shows its environment and chat only"` passes and wrote `plain-thread-light.png` and `plain-thread-dark.png`.
- [x] 3.2 Test "cost, subscription and turns". Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "cost, subscription and turns"` passes.
- [x] 3.3 Test "a task lead shows its task, stage and pull requests". Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a task lead shows its task, stage and pull requests"` passes and wrote `task-thread-light.png` and `task-thread-dark.png`.
- [x] 3.4 Test "a worker shows its lead's task facts". Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a worker shows its lead's task facts"` passes.
- [x] 3.5 Test "unknown and none look different". Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "unknown and none look different"` passes and wrote `pull-requests-none.png` and `pull-requests-unknown.png`.
- [x] 3.6 Test "files changed match the changes tool". Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "files changed match the changes tool"` passes.

## 4. Verification and pull request

- [x] 4.1 Run the whole spec once: `pnpm --filter @pi-gui/desktop run test:core:task-summary`, then `pnpm check` from the repository root. Done when both exit 0. Report the commands and results.
- [x] 4.2 Look at each of the six PNGs in `.artifacts/task-summary/` yourself (read the image files). Check that the card is open, under the topbar button, not clipped, readable in both appearances, and that "Unknown" and "No pull request" look different. Fix the styles and rerun 4.1 if not.
- [x] 4.3 Copy the six PNGs from `.artifacts/task-summary/` to `openspec/changes/floating-task-summary/screenshots/` with the same names, commit and push them. In the pull request description add a "Screenshots" section with one image per file, written as `![<file name>](https://github.com/<owner>/<repo>/blob/<branch>/openspec/changes/floating-task-summary/screenshots/<file>?raw=true)` (the form PR #10 uses), using the repository `gh repo set-default --view` prints and this task's branch. Done when `gh pr view --json body -q .body | grep -c 'floating-task-summary/screenshots/.*png?raw=true'` prints 6.

## Review fix round 1

Each task follows `design.md`, section "Review fix round 1". Write each new or changed test first and see it fail where the design says it fails. Then fix, and commit and push per task.

- [x] R1.1 Bounded, contained read of `openspec/lifecycle.json` and task-only `getTaskChanges` (design R1.1). Split `baseFromLifecycle` out of `readBase`. Add `readLifecycleJson`, the `isTaskCheckout` option and the `main.ts` wiring. Done when the new tests "a lifecycle file that is not a small regular file is ignored" (`pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-base.spec.ts`) and "task changes are refused for a checkout that is not a task" (`pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/review-owner.spec.ts`) pass, and `node --test plugins/lifecycle/test/state.test.ts` (which covers `readBase`) still passes.
- [x] R1.2 Primary branch from `git worktree list --porcelain` (design R1.2). Done when "the primary branch is found when the git folder is separate" passes in `task-base.spec.ts`.
- [x] R1.3 Pin the base ref when the short name is ambiguous (design R1.3). Done when "a tag with the same name does not replace the remote branch" passes in `task-base.spec.ts`.
- [x] R1.4 Add `complete` to the task changes result, add `taskFilesLabel`, and show the lower bound on the card (design R1.4). Done when "task changes above the file cap are marked incomplete" (`review-owner.spec.ts`) and "the files label says when the count is a lower bound" (`pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-summary-model.spec.ts`) pass.
- [x] R1.5 Copy the containing checkout's branch into the synthetic primary catalog entry (design R1.5). Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a Local thread in a sub-folder of a checkout shows its branch"` passes.
- [x] R1.6 Reset the open state on a thread change (design R1.6). Proven by the worker test in R1.10.
- [x] R1.7 Portal the card with fixed, clamped placement (design R1.7). Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "the card stays inside the window with the side panel open"` passes.
- [x] R1.8 Turns test with a held reply, and usage after the run is idle (design R1.8). Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "cost, subscription and turns"` passes.
- [x] R1.9 Lead test reads the `WorktreeRecord` (design R1.9). Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a task lead shows its task, stage and pull requests"` passes.
- [x] R1.10 Worker test expands first and selects by keyboard, there and back (design R1.10). Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a worker shows its lead's task facts"` passes.
- [x] R1.11 Unknown/none test waits on the exact `pr list` calls and on `[]` in state (design R1.11). Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "unknown and none look different"` passes.
- [x] R1.12 Changes test checks the exact card text and the two listed files (design R1.12). Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "files changed match the changes tool"` passes.
- [x] R1.13 Unit test commits the lifecycle file (design R1.13). Done when `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-base.spec.ts --grep "the base follows the lifecycle base and prefers the remote branch"` passes.
- [x] R1.14 Run `pnpm --filter @pi-gui/desktop run test:core:task-summary` and `pnpm check`. Both must exit 0. Regenerate the six screenshots, read each one, copy them over `openspec/changes/floating-task-summary/screenshots/`, and push.

Refuted in part, no task: finding 10, the part about isolating the lead's pull requests from the worker's. Every thread of a task carries the same list by the `task-pull-requests` spec, so reading the worker's own list is correct. Finding 11, the part about a bad failure handler. That handler is PR #62's pull request owner, which this PR does not change, and it is covered by `pull-request-owner.spec.ts` "a task is unknown until its lookups succeed".

## Review fix round 2

Each task follows `design.md`, section "Review fix round 2". Write or change each test first and see it fail where the design says it fails. Then fix, and commit and push per task.

- [x] R2.1 Read `openspec/lifecycle.json` through `git ls-tree` and `git cat-file` at HEAD, and remove the file system read (design R2.1). Rewrite the body of "a lifecycle file that is not a small regular file is ignored" so every case is committed, and add the uncommitted case. Done when `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-base.spec.ts --grep "a lifecycle file that is not a small regular file is ignored"` passes.
- [x] R2.2 Rename the lead's workspace in the lead test and check that the Worktree row shows the `WorktreeRecord` name (design R2.2). Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "a task lead shows its task, stage and pull requests"` passes.
- [x] R2.3 Accept only an exact `refs/remotes/origin/<base>` or `refs/heads/<base>` via `git show-ref --verify --quiet`, otherwise no base (design R2.3). Add "a base without an exact branch gives no base", and add `git branch jk` in the scenario 7 test. Done when `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-base.spec.ts` passes, including `--grep "the base follows the lifecycle base and prefers the remote branch"`.
- [x] R2.4 Remove the portal and position the card against `.topbar`. Make TaskSummary the last child of `<Topbar>` (design R2.4 and R2.5). Rename and extend the layout test, and add the keyboard steps to the Changes test. Done when `pnpm --filter @pi-gui/desktop run test:core:task-summary --grep "the card stays under its button inside the conversation column"` and `--grep "files changed match the changes tool"` pass.
- [x] R2.5 Run `pnpm --filter @pi-gui/desktop run test:core:task-summary`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-base.spec.ts apps/desktop/tests/unit/review-owner.spec.ts apps/desktop/tests/unit/task-summary-model.spec.ts` and `pnpm check`. All must exit 0. Regenerate the six screenshots, read each one (the card must sit under the button, unclipped), copy them over `openspec/changes/floating-task-summary/screenshots/`, and push.
