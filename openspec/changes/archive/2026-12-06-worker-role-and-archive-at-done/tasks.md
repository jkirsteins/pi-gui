# Tasks

## 1. Role from the first message

- [x] 1.1 Write `plugins/lifecycle/test/lifecycle-role-recovery.test.ts`, driving the real extension with a fake pi like `lifecycle-merge-ready.test.ts` does (git worktree with `openspec/config.yaml`, saved session entries, `input` event). Add the two tests named in `specs/role-models/spec.md` and see them fail.
- [x] 1.2 In the input hook of `plugins/lifecycle/extensions/lifecycle.ts`, decide the assignment from the first saved user message, or from `event.text` when there is none (design.md, decision 1). Verify: both new tests and the whole of `plugins/lifecycle/test/assign.test.ts` pass with `node plugins/lifecycle/bin/check.mjs`.

## 2. Archive workers at Done

- [x] 2.1 In `apps/desktop/tests/core/task-done-stand-down.spec.ts`, rename the two stand-down tests to the names in `specs/task-stages/spec.md`. Add an idle implementer child to the first test and assert what the scenarios state: both workers archived, wake-up completed (not paused), lead not archived and still selected, and the outside thread not archived. See them fail.
- [x] 2.2 Archive the lead's descendants at the end of `standDownTask` in `apps/desktop/electron/application/app-store.ts`, sharing the per-thread archive steps with `archiveSession` (design.md, decision 2). Verify: both stand-down tests pass, and `apps/desktop/tests/core/archive-finished-task.spec.ts` still passes.

## 3. Card text

- [x] 3.1 Change `ARCHIVE_QUESTION` in `plugins/lifecycle/src/archive-offer.ts` and `QUESTION` in `apps/desktop/tests/core/archive-finished-task.spec.ts` to "Task done. Archive this thread?". Verify: `archive-finished-task.spec.ts -g "a finished task's lead offers to archive the task"` and `plugins/lifecycle/test/archive-offer.test.ts` pass.

## 4. Checks

- [x] 4.1 Run the repository checks from `docs/ci-baseline.md` that cover `plugins/lifecycle` and `apps/desktop` (typecheck, lint, unit tests) and fix what this change breaks.
