## 1. Base

- [x] 1.1 Merge `origin/jk` into the branch. Do this before any other step. Then run `openspec validate epic-workflow-skipped-subtasks --strict` and `pnpm build:shared`. If the merged main spec's "Plain code decides when a subtask starts" differs from the text this delta was copied from, report it to the lead.

## 2. Rules

- [x] 2.1 Extend the tests "start and wait decisions" and "a subtask's result comes from its lead's task state" in `workflow-scheduler.spec.ts` with the skipped cases. Write the test "a skipped subtask is settled but neither done nor failed" in `workflow-progress.spec.ts`. See them fail.
- [x] 2.2 Change the Rust core and the WebAssembly boundary (design 1 and 2). Rebuild with `pnpm build:client-core`.
- [x] 2.3 Change the status, kinds, counts and board model in the contracts, and `subtaskResult` (design 3 and 4). Leave `skipped` out of the hashed counts in `thread-list-parity.spec.ts` (design 9). Do not record the digests again.

## 3. Plan change

- [x] 3.1 Write the tests "an approved skip is saved" and "skips that are refused, declined or out of date change nothing" in `workflow-plan.spec.ts`. See them fail. The first test also covers the tool description and a thread that decides its plan changes (`changeSetup(() => true)`).
- [x] 3.2 Add `skip` to `PlanChange`, `changePlan`, the tool, the card and the decision text (design 3 and 5).
- [x] 3.3 Write the test "a skipped subtask stays skipped over later runs and its dependents start" in `workflow-runner.spec.ts`. Make it pass.

## 4. Agent wording

- [x] 4.1 Write the test "the workflow thread is told that it can skip a subtask" in `workflow-runner.spec.ts`. Change the failed subtask message and the agent instructions (design 6).

## 5. Board and phone

- [ ] 5.1 Write the test "a skipped subtask reaches the phone as a waiting row that reads Skipped" in `phone-projection.spec.ts`. Map the kind (design 8).
- [ ] 5.2 Write the test "a skipped subtask shows on the board" in `epic-workflow.spec.ts`. The scripted model server calls `update_epic_plan` with `skip` for the prompt "Skip TASK-1.2". Add the icon, the summary part and the style (design 7).

## 6. Checks

- [ ] 6.1 Run every "Verified by" command of this change, the whole of `workflow-*.spec.ts`, `thread-list-parity.spec.ts` and `phone-view.spec.ts` in the unit tests, `cargo test -p pi-client-core -p pi-client-wasm`, and `pnpm check`.
