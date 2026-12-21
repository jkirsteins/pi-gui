## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, signatures, texts and file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.

## 1. The shared rule (Decision 1)

- [x] 1.1 In `apps/desktop/tests/unit/thread-groups.spec.ts`, write "each kind of thread gets its read-only entry" from its scenario in `specs/epic-workflow/spec.md`. See it fail.
- [x] 1.2 In `apps/desktop/contracts/task-threads.ts`, add `topThreadOf`, `ReadOnlyEntry` and `readOnlyEntryOf` as in Decision 1, and make `taskLeadOf` use `topThreadOf`. Run the scenario's `Verified by` command and the whole `apps/desktop/tests/unit/thread-groups.spec.ts`.

## 2. The composer (Decision 2)

- [x] 2.1 In `apps/desktop/tests/core/epic-workflow.spec.ts`, write "a subtask lead and its worker are read-only, and chat with workflow returns" as in Decision 3. See it fail.
- [x] 2.2 In the same file, change "a lead thread shows no card and no waiting mark" as in Decision 3.
- [x] 2.3 Pass `readOnlyEntry` from `apps/desktop/src/app/use-task-threads.ts` and use it in `apps/desktop/src/features/conversation/composer-panel.tsx` as in Decision 2. Remove the old inline check.
- [x] 2.4 Run the `Verified by` command of each scenario in `specs/epic-workflow/spec.md`.
- [x] 2.5 Regression: run `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "a worker and a helper are read-only, and chat with lead returns|a plain thread and its child|a worker's question card is answerable from its pill"`. All must pass.

## 3. Close

- [x] 3.1 Review the diff for duplicate read-only logic: `composer-panel.tsx` must not inspect `taskThreads` roles or `workflows` for the read-only decision.
- [x] 3.2 Run `pnpm --filter @pi-gui/desktop run typecheck` and fix what it reports.
