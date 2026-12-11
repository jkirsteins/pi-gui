# Tasks

Run every e2e command with `PI_GUI_PROCESS_ROLE`, `PI_GUI_RUNTIME_CONFIG`, `PI_SESSION_FILE`, `PI_SESSION_ID` and `PI_GUI_LAG_PROBE` unset, as the Verified-by commands do. Write each test first and see it fail before the fix. Line numbers refer to `origin/jk` at fe8c19bc.

## 0. Update the branch

- [x] 0.1 Run `git fetch origin jk`, then `git merge origin/jk`. This makes a merge commit. Do not rebase and do not force-push. Resolve conflicts in favour of `origin/jk`; this branch has no product changes yet. Run `pnpm install`, then push.

## 1. Tests

- [ ] 1.1 In `apps/desktop/tests/core/sidebar-nav.spec.ts`, add a helper `activeThreadRows(window)` that returns `window.locator(".sidebar .session-row--active")`.
- [ ] 1.2 Add the test "a non-thread view replaces an open thread".
  - Start with `createBacklogFixture` and `launchBacklogFixture(fixture, { repositories: [fixture.alpha] })` from `../helpers/backlog-fixtures`. Create a thread with `createSessionViaIpc(window, fixture.alpha, "Highlight thread")`.
  - Repeat these steps for three views, in this order: the "New thread" button (exact) with test id `new-thread-logo`; the "Scheduled" button (exact) with test id `scheduled-tasks-view`; the test id `sidebar-backlog` with test id `backlog-view`.
    1. Click the thread row's `.session-row__select`. Expect `composer` to be visible and the row to have the class `session-row--active`.
    2. Click the view's button. Expect the view's test id to be visible.
    3. Expect `activeThreadRows` to have count 0. Pass the view's test id as the assertion message.
  - Before the fix it fails on the first view with count 1 (spiked on origin/jk).
- [ ] 1.3 Add the test "the open thread row is highlighted again, in a folder group and when pinned".
  - Start with one workspace, as `launchWithThread` does. Call `chooseThreadGrouping(window, "workspace")` before you create any thread.
  - Create "Pinned thread" with `createNamedThread`. Pin it with `window.piApp.setSessionPinned({ workspaceId, sessionId }, true)`, with both ids from `getDesktopState`.
  - Create "Folder thread".
  - The folder row is `.sidebar .workspace-group .session-list--history .session-row` with the text "Folder thread". The pinned row is `.sidebar [aria-label="Pinned threads"] .session-row` with the text "Pinned thread".
  - Repeat these steps for each of the two rows:
    1. Click "Scheduled" (exact), and expect `scheduled-tasks-view` to be visible.
    2. Click the row's `.session-row__select`.
    3. Expect the row to have the class `session-row--active`, and `activeThreadRows` to have count 1.
  - It passes before and after the fix, because it guards against a regression.
- [ ] 1.4 Update the test that relied on the bug: `apps/desktop/tests/core/model-scope-toggle.spec.ts`, "switches between app-global and per-repo model scope while worktrees inherit root repo settings".
  - Find the line `await window.locator(".session-row--active .session-row__select").first().click();`, which comes after `openNewThread(window)`.
  - Replace it with `const { selectedSessionId } = await getDesktopState(window);`, then a click on `.sidebar .session-row[data-session-id="${selectedSessionId}"] .session-row__select` (`.first()`).
  - `getDesktopState` is already imported.

## 2. Fix

- [ ] 2.1 In `apps/desktop/src/features/threads/sidebar.tsx`, `ThreadSessionRow` (about line 1924), change `const rowActive = active && !tree?.runViewActive;` to `const rowActive = active && Boolean(tree?.threadsViewActive);`.
- [ ] 2.2 In the same file, delete `readonly runViewActive: boolean;` from the `ThreadListContext` type (about line 224), and delete `runViewActive: activeView === "run",` from `threadListContext` (about line 430). Keep `activeView` in the `useMemo` dependencies. Do not change `active`, `isSelectedThread`, the quick answer rule or the reveal effect (design decisions 4 and 5).
- [ ] 2.3 Run the two Verified-by commands. All pass.

## 3. Finish

- [ ] 3.1 With the same environment, run these whole core specs: `sidebar-nav`, `model-scope-toggle`, `project-runs`, `sidebar-hierarchy`, `navigation`, `backlog-viewer`, `settings-appearance` and `sidebar-stage-badge`. All pass. Rerun a failure once before you treat it as real; two tests there were flaky in the spikes.
- [ ] 3.2 Run `pnpm check` from the repository root. It passes.
