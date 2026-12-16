## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Run `pnpm install` once in the worktree (it has no `node_modules`).
- [ ] 0.2 Read `design.md` first. It has the names, texts and file paths. Use them as written.
- [ ] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Test helpers (Decision 6)

- [ ] 1.1 Update `plugins/lifecycle/test/support/harness.ts` as in Decision 6: `sessionMessages`, `buildSessionProjection`, the `sendMessage` that records `taskStates`, `taskState()` and `restart()`.
- [ ] 1.2 Add `buildSessionProjection: () => ({ messages: [] })` and a `sendMessage` to the fakes in `lifecycle-workers.test.ts`, `lifecycle-helpers.test.ts`, `lifecycle-role-recovery.test.ts`, `lifecycle-setup-offer.test.ts` and `role-guard.test.ts`. Add `taskState()` to the `thread` object in `lifecycle-workers.test.ts`. Run `pnpm --dir plugins/lifecycle test`; it must still pass with today's code.

## 2. Task state as a message (Decisions 1 to 4)

- [ ] 2.1 Write `plugins/lifecycle/test/lifecycle-task-state-message.test.ts` with the two tests named in `specs/task-state/spec.md`, using the harness. For the second test: run twice, check the second run adds nothing to `taskStates`; call `restart()`, run, check nothing was added; then replace the contents of `sessionMessages` with only `{ role: "compactionSummary", summary: "s" }`, run, and check one new entry equal to the first. Run both `Verified by` commands and see them fail.
- [ ] 2.2 In `plugins/lifecycle/extensions/lifecycle.ts`, add `TASK_STATE_TYPE`, `taskStateBlock(p, state)` and `lastTaskState(ctx)`, and replace the `sections.push([...Task state...])` with the `pi.sendMessage(..., { deliverAs: "nextTurn" })` call guarded by `lastTaskState(ctx) !== block` (Decisions 1 to 3).
- [ ] 2.3 Change line 3 of `plugins/lifecycle/prompts/always.md` to the text in Decision 4.
- [ ] 2.4 Update the tests that read Task state lines from the system prompt to read them from the Task state message instead, keeping their names: `lifecycle-workers.test.ts` ("the Task state section lists the task's workers", "the Task state section says when there are no workers"), `lifecycle-task-kind.test.ts` ("the task state and the first lifecycle message name the kind"), `lifecycle-switch-task-kind.test.ts` ("a designer that started before a switch follows the new kind on its next run") and `workflow-lead.test.ts` ("a workflow lead gets the workflow rules, and other leads do not"). Their scenarios are in `specs/task-workers`, `specs/task-kind` and `specs/epic-workflow`.
- [ ] 2.5 Run the `Verified by` command of every scenario in `specs/task-state` (except the live one), `specs/task-workers`, `specs/task-kind` and `specs/epic-workflow`. Run `pnpm --dir plugins/lifecycle test` and fix any other test that read Task state from the system prompt. Commit and push.

## 3. Live cache check (Decision 5)

- [ ] 3.1 Write `plugins/lifecycle/test/live/task-state-cache.live.mjs` as in Decision 5.
- [ ] 3.2 Run `node plugins/lifecycle/test/live/task-state-cache.live.mjs`. It must pass and print a second-run ratio of at least 0.8. Put the printed numbers in the pull request description, with the cache TTL finding from `design.md`. Commit and push.

## 4. Finish

- [ ] 4.1 Run the repository's baseline checks from `docs/ci-baseline.md` that cover `plugins/lifecycle`. Review the diff for leftover code (the old Task state `sections.push` must be gone). Commit and push.
