# Design

## Context

This design is written against `origin/jk` at fe8c19bc. The worktree's HEAD is 643 commits behind it, and `sidebar.tsx` changed a lot in between. The implementer merges `origin/jk` first (tasks.md, task 0.1).

On `origin/jk`, `apps/desktop/src/features/threads/sidebar.tsx` works like this:

- `Sidebar` builds `threadListContext` (`ThreadListContext`) with `selectedKey`, `runViewActive: activeView === "run"` and `threadsViewActive: activeView === "threads"`. The provider wraps the whole thread list, including the pinned group, the archived group and the `DragOverlay`.
- Every row kind sets the prop `active` by comparing with the selected thread: `isSelectedThread(...)` for folder, time and pinned rows, `tree.selectedKey === sessionThreadKey(child)` for nested children, and a direct compare in the pinned drag overlay.
- All rows render through `ThreadSessionRow`. It computes `const rowActive = active && !tree?.runViewActive;`, and `rowActive` sets the class `session-row--active`.
- So today only the run view (`activeView === "run"`) clears the thread highlight. New thread, Scheduled and Backlog keep it. `App.tsx` still passes `selectedSession` on every page.
- `runViewActive` is used only in that one line.
- `threadsViewActive` is already used to hide a row's quick answer while the thread is on screen.

## Decisions

1. **One line in `ThreadSessionRow`.** Change `const rowActive = active && !tree?.runViewActive;` to `const rowActive = active && Boolean(tree?.threadsViewActive);`. Every row kind goes through this line, the drag overlay included, so one change covers them all. The run view keeps its behaviour, because "run" is not "threads".
2. **Remove `runViewActive`.** After decision 1 nothing reads it. Delete it from the `ThreadListContext` type and from the `threadListContext` value. The `useMemo` dependency `activeView` stays, because `threadsViewActive` still uses it.
3. **Rows outside the context.** Without a provider `tree` is undefined and `rowActive` is false. On `origin/jk` every `ThreadSessionRow` renders inside the provider, so this changes nothing today. It is the safe default: a row that cannot know the view is not highlighted.
4. **No change to `active` itself.** `active` also drives the quick answer rule (`!(tree?.threadsViewActive && active)`), and that rule must stay. Only `rowActive` changes.
5. **The reveal effect keeps `selectedSession`.** The effect "Reveal ancestors when another surface selects or renames a nested thread" only expands the collapsed parents of the selected thread. It does not highlight. If it were tied to the thread view, coming back to a thread would re-open parents that the user had collapsed.
6. **No change in `App.tsx`, in the app state, in the folder row highlight or in the run rows.** The selected thread stays selected on the other pages.
7. **Fix one test that relied on the bug.** `apps/desktop/tests/core/model-scope-toggle.spec.ts` ("switches between app-global and per-repo model scope ...") opens the New thread page and then clicks `.session-row--active .session-row__select` to go back to the thread. With the fix no row is active there, and the click times out. The step now clicks `.sidebar .session-row[data-session-id="<selectedSessionId>"] .session-row__select`, with the id read from `getDesktopState(window).selectedSessionId`.

## Spikes

All spikes ran outside the worktree. They used a detached checkout of `origin/jk` at `/private/var/tmp/jk-spike` (made with `git worktree add`), with `pnpm install` and `pnpm build`. Spike tests are in `/private/var/tmp/spike-jk/spike.spec.ts`, and they import the jk test helpers.

1. **Before the fix.** These were the first spike tests. They were later merged into the two scenario tests (spike 7):
   - (1) Open a thread, then click New thread.
   - (2) Using the backlog fixture with one repository: open a thread, click Scheduled, then click Backlog.
   - (3) Use workspace grouping, a pinned thread and a folder thread. From Scheduled, click the folder row, then from Scheduled click the pinned row.

   Results: (1) and (2) fail with "Expected: 0, Received: 1" on `.sidebar .session-row--active`. (3) passes.

2. **With decisions 1 and 2.** The diff is 1 line added and 3 removed. All three spike tests pass.
3. **Regression run with the fix.** I ran these core specs: `sidebar-nav`, `settings-appearance`, `sidebar-hierarchy`, `navigation`, `sidebar-stage-badge`, `model-scope-toggle` and `project-runs`. 55 passed and 3 failed.
   - `project-runs` "an active script shows stop and show instead of run" and `sidebar-hierarchy` "top-level titles line up in workspace grouping" passed on a rerun with the fix. They also pass without it. They are flaky and not related.
   - `model-scope-toggle` failed again with the fix and passes without it. Its cause is decision 7. With the test change, it passes with the fix.
4. **Other tests that read `.session-row--active`.** These do not change: `archive-finished-task`, `extension-continuation`, `extension-custom-messages`, `extension-examples`, `merge-card`, `persistence`, `review-turns` and `task-kind-chip`. I read each of them. Each one checks the row while the thread view, and its composer, is on screen.
5. **Environment.** The test app must run with `PI_GUI_PROCESS_ROLE` and `PI_GUI_RUNTIME_CONFIG` unset. Inside a pi-gui thread they are inherited, and then the app cannot write its catalog, so no workspace loads. The Verified-by commands unset them, like the other specs on jk do.
   - The test runner script `test:e2e:runner` and `sidebar-nav.spec.ts` are the same on HEAD and on `origin/jk`.
   - `openspec/specs/sidebar-nav/spec.md` is also the same, so the delta spec applies to both.
6. **Local setup.** After `pnpm install`, `node_modules/electron/dist` can be incomplete. In that case, unpack it from the Electron download cache (`~/Library/Caches/electron`) and write `path.txt`.

7. **Merged scenario test.** The scenarios for New thread and for Scheduled and Backlog check one behaviour: no thread row is active on a non-thread view. So they are one scenario with one test (`/private/var/tmp/spike-jk/merged.spec.ts`). It opens the thread before each of the three views and checks zero active rows on each. On origin/jk it fails on the first view ("Expected: 0, Received: 1"). With decisions 1 and 2 it passes.

## Risks

- A test that clicks the highlighted row while another page is open breaks. The spikes found one such test (decision 7). A search of `apps/desktop/tests` on `origin/jk` found no other.
