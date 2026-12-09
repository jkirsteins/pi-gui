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

- [x] 5.1 Add the script `test:core:task-pull-requests` to `apps/desktop/package.json` (design Decision 10). In `apps/desktop/tests/core/task-pull-requests.spec.ts` write the test "a worker's new pull request reaches the lead's state" as the scenario and design Decision 10 say. Read the lead's and the worker's records with `sessionOf` from `apps/desktop/tests/helpers/stop-work-rig.ts` and `expect.poll(...).toEqual(...)`. Do not read the DOM. See it fail: before task 6.1 the lead's record has no `pullRequests`.

## 6. Store wiring

- [x] 6.1 Wire the owner into `DesktopAppStore` as design Decision 8 says: constructor, session event listener, `initialize()`, `setUnits` and the `pullRequestsFor` callback in `refreshState`, and `pullRequests` in `buildSessionRecord`. Check that the field survives session event updates (`applySessionEventState`, `syncDerivedSessionState` and `patchSession` keep unknown fields). Verify with `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/desktop-app-state.spec.ts`, then the command of task 5.1, which must now pass.

## 7. Integration

- [x] 7.1 Run every scenario's "Verified by" command of this change, `pnpm --filter @pi-gui/desktop build && pnpm --filter @pi-gui/desktop exec node scripts/run-core-spec.mjs apps/desktop/tests/core/task-done-stand-down.spec.ts` (its fake `gh` now also meets the new owner), `openspec validate track-task-pull-requests --strict`, and the baseline checks in `docs/ci-baseline.md` (including `check:architecture` and `test:guards`). Verify they all pass.
- [x] 7.2 Check that the diff touches no file under `apps/desktop/src/` (no renderer change). Review the diff for unused code, duplicate paths and abstractions the design does not name. Simplify, rerun the affected checks, commit and push.

## Review fix round 1

Each task is planned in full in `design.md`, section "Review fix round 1". Write each new or changed test first and see it fail where the plan says it fails.

- [x] R1.1 A new created URL calls `onChanged` when it changes the folder's list (design R1.1; new test "a new created url is published as unknown at once").
- [x] R1.2 Created URLs are recorded for any folder; recording one in a folder that is not yet a unit calls `onChanged` (design R1.2; new test "a pull request created before its folder is tracked is kept").
- [x] R1.3 `pump()` skips paths that are no longer units with `refresh: true`, and resolves idle waiters itself (design R1.3; new test "a folder that is no longer looked up starts no lookup").
- [x] R1.4 `decodeSavedFile` validates URLs, branch, times, folder paths and pull request keys (design R1.4; new test "an invalid saved file turns the owner off").
- [x] R1.5 A view in gh's spelling of the URL is accepted, and the created URL takes that spelling (design R1.5; new test "a created pull request is kept under gh's spelling of its url").
- [x] R1.6 The branch-and-created test checks the exact `gh pr list` args and gets the branch items in reverse order (design R1.6).
- [x] R1.7 The unknown-until test checks that the first view ran (design R1.7).
- [x] R1.8 The refresh-triggers test uses Node's mock timers with exact times (design R1.8).
- [x] R1.9 Run the checks in design "R1 verification", then commit and push.

Refuted findings: none.

## Review fix round 2

Each task is planned in full in `design.md`, section "Review fix round 2".

- [x] R2.1 Check `isTaskFolder(path)` before any created URL of a folder that is not yet a unit is stored or saved; `idle()` waits for those checks (design R2.1; changed test "a pull request created before its folder is tracked is kept", new test "a pull request created in an ordinary folder is not saved").
- [x] R2.2 Accept a `gh pr view` result only when its URL equals the recorded one, ignoring case (design R2.2; new test "a view of another repository leaves the created pull request unknown").
- [x] R2.3 Run the checks in design "R2 verification", then commit and push.

Refuted findings: none.

## Review fix round 3

- [x] R3.1 `idle()` loops until no check, queued item or running refresh is left (design "Review fix round 3"; new test "idle waits for a folder check that starts while a refresh runs"), then run the checks in design "R3 verification", commit and push.

Refuted findings: none.
