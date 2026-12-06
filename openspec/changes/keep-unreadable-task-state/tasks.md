# Tasks

## 1. Task state tells missing from unreadable

- [x] 1.1 Replace the test "unreadable task state counts as absent" in `plugins/lifecycle/test/state.test.ts` with "unreadable task state is reported apart from missing state". Verify: it fails before 1.2.
- [x] 1.2 Add `loadState(root)` to `plugins/lifecycle/src/state.ts` returning `{ state }`, `{ missing: true }` or `{ error }`; keep `readState` as the valid-state shortcut. Verify: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "unreadable task state is reported apart from missing state"` passes.

## 2. Slim the branch to the state-file fix

- [ ] 2.1 Remove from the branch: the e2e test "a thread in a task worktree of an OpenSpec project runs under the lifecycle with no package installed" in `apps/desktop/tests/core/extensions.spec.ts` (and its now-unused imports); the asset-failure fallback in `plugins/lifecycle/extensions/lifecycle.ts` (`lifecycleUnavailable`, the try/catch in `createLifecycle`, the eager `PROMPTS` loading in `loadAssets`); the git-failure handling (`locateProblem`, `looksLikeOpenSpecTaskWorktree`, `gitProblem`); and `assetsProblem`. Verify: `git diff origin/jk -- apps/desktop` prints nothing, and `grep -rn "locateProblem\|lifecycleUnavailable\|looksLikeOpenSpecTaskWorktree\|assetsProblem\|gitProblem" plugins/lifecycle` prints nothing.
- [ ] 2.2 Move the test "unreadable task state is reported and kept" into `plugins/lifecycle/test/unreadable-state.test.ts`, delete `plugins/lifecycle/test/failures.test.ts`, and make the state warning text say that the state file cannot be read (no "Lifecycle cannot run" wording, since the lifecycle still runs). The test also checks the dock status and that a second turn shows no second message. Verify: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/unreadable-state.test.ts "unreadable task state is reported and kept"` passes, and fails with the `loadState` checks removed from `extensions/lifecycle.ts`.

## 3. Integration

- [ ] 3.1 Merge `origin/jk` into the branch (no rebase). `jk` already carries the same Prettier fix for `openspec/changes/archive/2026-12-06-simplify-sidebar-thread-indicators/design.md` that this branch made, so that file must end up identical to `origin/jk`. Verify: `git diff origin/jk -- openspec/changes/archive` prints nothing, and `pnpm --dir plugins/lifecycle test` and `pnpm check` pass.
