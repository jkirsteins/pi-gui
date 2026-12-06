# Tasks

## 1. Regression test for the root cause

- [x] 1.1 Add the e2e test "a thread in a task worktree of an OpenSpec project runs under the lifecycle with no package installed" to `apps/desktop/tests/core/extensions.spec.ts`: agent settings with `packages: []`, a git repository with `openspec/config.yaml`, a linked worktree opened as the workspace, one message through the scripted OpenAI server. Verify: it passes, and fails when the `createLifecycleBuiltin(...)` entry is removed from `apps/desktop/electron/main.ts` (put it back afterwards).

## 2. Task state tells missing from unreadable

- [x] 2.1 Replace the test "unreadable task state counts as absent" in `plugins/lifecycle/test/state.test.ts` with "unreadable task state is reported apart from missing state". Verify: it fails before 2.2.
- [x] 2.2 Add `loadState(root)` to `plugins/lifecycle/src/state.ts` returning `{ state }`, `{ missing: true }` or `{ error }`; keep `readState` as the valid-state shortcut. Verify: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/state.test.ts "unreadable task state is reported apart from missing state"` passes.

## 3. The plugin reports what stops it

- [x] 3.1 Write `plugins/lifecycle/test/failures.test.ts` with "unreadable assets give a warning instead of a load error", "a git failure in a task worktree is reported and retried" and "unreadable task state is reported and kept", driving the extension through a fake pi as `lifecycle-merge-ready.test.ts` does. Verify: all three fail before 3.2.
- [x] 3.2 Add `plugins/lifecycle/src/failures.ts` (warning texts, the once-per-problem rule, and the no-git check for a linked worktree with `openspec/config.yaml`). In `extensions/lifecycle.ts`: read all assets at load and fall back to the reduced warning-only extension when that fails; do not cache a failed locate; use `loadState` so unreadable state is warned about, never overwritten, and refused by `set_stage`. Verify: each test from 3.1 passes with `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/failures.test.ts "<name>"`, and `pnpm --dir plugins/lifecycle test` passes.

## 4. Integration

- [ ] 4.1 Run the full repository check. Verify: `pnpm check` passes.
