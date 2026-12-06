# Tasks

## 1. Git status in desktop state

- [x] 1.1 Write `apps/desktop/tests/unit/workspace-records.spec.ts` with the three named tests from the spec and see them fail
- [x] 1.2 Add required `isGitRepository: boolean` to `WorkspaceRecord` in `apps/desktop/contracts/desktop-state.ts`
- [x] 1.3 Fill it in `buildWorkspaceRecords` (`apps/desktop/electron/application/app-store-utils.ts`) from the worktree catalog as described in design.md
- [x] 1.4 Update every test fixture and helper that builds a `WorkspaceRecord` so `pnpm typecheck` passes

## 2. New thread environment default

- [x] 2.1 Write `apps/desktop/tests/core/new-thread-environment.spec.ts` with the five named tests from the spec and see them fail
- [x] 2.2 In `use-new-thread-controller.tsx`, default and reset the stored choice to `"worktree"`, derive the effective environment from the selected root folder's `isGitRepository`, and send the effective value to `startThread`
- [x] 2.3 In `new-thread-view.tsx`, show the effective environment and disable the Worktree button for non-git folders
- [x] 2.4 Run the full core suite (`pnpm --dir apps/desktop run test:e2e:core`) and fix tests that relied on the old Local default by choosing Local explicitly

## 3. Baseline

- [x] 3.1 `pnpm check` passes
- [x] 3.2 Every scenario's Verified by command passes
