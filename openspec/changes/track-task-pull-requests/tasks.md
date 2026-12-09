# Tasks

Read `design.md` first. It names every file, function, signature and command. Write each test first, see it fail, then make it pass. Commit and push after each scenario that passes.

## 1. Contract

- [x] 1.1 Add `apps/desktop/contracts/pull-requests.ts` with `PullRequestState` and `PullRequestRecord` (design Decision 5). Add `readonly pullRequests?: readonly PullRequestRecord[]` to `SessionRecord` in `apps/desktop/contracts/desktop-state.ts`, with a one-line comment: absent means unknown, empty means none. Verify with `pnpm --filter @pi-gui/desktop run typecheck`.

## 2. Reading created pull request URLs

- [x] 2.1 In `apps/desktop/tests/unit/pull-request-owner.spec.ts` write the test "pull request urls are taken only from gh pr create commands" exactly as the scenario says. Then add `apps/desktop/electron/pull-requests/created-urls.ts` with `createdPullRequestUrls(command, output): string[]` (design Decision 3). Verify the scenario's command passes.

## 3. Tracked folders

- [x] 3.1 Write the test "only task worktrees are tracked". Build the four folders in a temporary directory with `git init`, an empty commit and `git worktree add`; write `.pi/task/state.json` where the scenario says. Then add `apps/desktop/electron/pull-requests/units.ts` with `pullRequestUnits` (design Decision 2). The owner part of this test needs task 4.1; finish it after 4.1. Verify the scenario's command passes.

## 4. The owner

- [x] 4.1 Write the tests "a task is unknown until its lookups succeed", "a failed refresh keeps the last known list" and "branch and created pull requests are listed with their own states". Use a fake `CommandRun` that answers `git branch --show-current` with `pi/ship` and answers `gh` from a table the test changes between steps; record every call. Feed a created URL through `observe(path, toolStarted)` then `observe(path, toolFinished)` events shaped like `SessionDriverEvent` (`toolName: "bash"`, `input: { command: "gh pr create --fill" }`, `output: { content: [{ type: "text", text: "<url>" }] }`). Then add `apps/desktop/electron/pull-requests/pull-request-owner.ts` with `PullRequestOwner` (design Decisions 3 to 7). Verify the three scenarios' commands pass.
- [x] 4.2 Write the test "saved results are known at launch": two owners on the same temporary user data folder; the second one's `run` always rejects. Make it pass with the saved file of design Decision 7. Verify the scenario's command passes.
- [x] 4.3 Write the tests "refresh triggers" and "lookups are bounded" as the scenarios say. For the bound, the fake `run` counts commands in flight and resolves each after 50 ms. Make them pass with the queue and timers of design Decision 6. Verify both scenarios' commands pass, and run the whole file five times in a row (`--repeat-each 5`) to check the timing tests are stable.

## 5. End to end in Electron

- [ ] 5.1 Add the script `test:core:task-pull-requests` to `apps/desktop/package.json` (design Decision 10). In `apps/desktop/tests/core/task-pull-requests.spec.ts` write the test "a worker's new pull request reaches the lead's state" as the scenario and design Decision 10 say. Read the lead's and the worker's records with `sessionOf` from `apps/desktop/tests/helpers/stop-work-rig.ts` and `expect.poll(...).toEqual(...)`. Do not read the DOM. See it fail: before task 6.1 the lead's record has no `pullRequests`.

## 6. Store wiring

- [ ] 6.1 Wire the owner into `DesktopAppStore` as design Decision 8 says: constructor, session event listener, `initialize()`, `setUnits` and the `pullRequestsFor` callback in `refreshState`, and `pullRequests` in `buildSessionRecord`. Check that the field survives session event updates (`applySessionEventState`, `syncDerivedSessionState` and `patchSession` keep unknown fields). Verify with `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/desktop-app-state.spec.ts`, then the command of task 5.1, which must now pass.

## 7. Integration

- [ ] 7.1 Run every scenario's "Verified by" command of this change, `pnpm --filter @pi-gui/desktop build && pnpm --filter @pi-gui/desktop exec node scripts/run-core-spec.mjs apps/desktop/tests/core/task-done-stand-down.spec.ts` (its fake `gh` now also meets the new owner), `openspec validate track-task-pull-requests --strict`, and the baseline checks in `docs/ci-baseline.md` (including `check:architecture` and `test:guards`). Verify they all pass.
- [ ] 7.2 Check that the diff touches no file under `apps/desktop/src/` (no renderer change). Review the diff for unused code, duplicate paths and abstractions the design does not name. Simplify, rerun the affected checks, commit and push.
