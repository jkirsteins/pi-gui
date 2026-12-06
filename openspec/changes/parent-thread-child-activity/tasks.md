# Tasks

## 1. Status logic

- [x] 1.1 Add unit tests "idle parent shows children-running while a child runs", "running grandchild rolls up to every ancestor", "archived or pinned children do not roll up" and "status mark priority with nested threads" to `apps/desktop/tests/unit/thread-groups.spec.ts`; confirm they fail before the change.
- [x] 1.2 Add `"children-running"` to `ThreadIndicator` and make `threadIndicator` walk nested children with the priority in design.md; verify with `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts` (all tests, including "a thread with an open question is marked as waiting, ahead of running", pass).

## 2. Sidebar rendering

- [x] 2.1 Render `.session-row__status--children-running` with `title="A child thread is working"` in `apps/desktop/src/features/threads/sidebar.tsx`, and style it in `apps/desktop/src/styles/sidebar.css` as a spinner whose arc color differs from the running spinner, using only defined theme variables; verify with `pnpm --filter @pi-gui/desktop run typecheck` and the core tests in 3.x.

## 3. Electron verification

- [x] 3.1 Add `test:core:sidebar-child-activity` to `apps/desktop/package.json`, following the existing `test:core:*` scripts, pointing at `apps/desktop/tests/core/sidebar-child-activity.spec.ts`.
- [x] 3.2 Write `apps/desktop/tests/core/sidebar-child-activity.spec.ts` with the tests "parent shows children working while a child runs", "children working mark differs from the running spinner" and "a waiting child marks its parent as waiting". Seed parent and child sessions and their link the way `tests/core/thread-hierarchy-archive.spec.ts` does, drive runs with `emitTestSessionEvent` as in `tests/core/parallel-runs.spec.ts`, and open a question as in `tests/core/question-cards.spec.ts`; verify with `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity`.
- [x] 3.3 Run the neighbouring suites to check for regressions: `pnpm --filter @pi-gui/desktop run test:core:parallel`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/core/question-cards.spec.ts apps/desktop/tests/core/thread-hierarchy-archive.spec.ts` (with the same env as the core scripts), and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sidebar-stage-badge.spec.ts`.
