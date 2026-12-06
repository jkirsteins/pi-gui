# Tasks

## 1. Worker record and decisions

- [ ] 1.1 Write `plugins/lifecycle/test/workers.test.ts` with "the worker record round-trips and stays out of git", then add `plugins/lifecycle/src/workers.ts` with `readWorkers`/`writeWorkers` for `.pi/task/workers.json`. Verify: that test passes.
- [ ] 1.2 Add the pure decisions to `src/workers.ts` (create decision with brief validation via `nextAssignment`, lead briefs refused, record on success, release on `Unknown thread`) as described in design.md decisions 2, 5 and 6. Verify: covered by the extension tests in group 2.

## 2. Extension wiring

- [ ] 2.1 Write `plugins/lifecycle/test/lifecycle-workers.test.ts` with a fake pi that drives `tool_call`, `tool_result`, `tool_execution_end`, `input` and `before_agent_start` for one or more threads in a temporary task worktree, and every test named in `specs/task-workers/spec.md`. Verify: the tests fail before 2.2.
- [ ] 2.2 In `plugins/lifecycle/extensions/lifecycle.ts`: check `create_child_thread` in `tool_call` with the in-memory reservation, record or release in `tool_result` and `tool_execution_end`, release on `send_message_to_thread` `Unknown thread`, and list workers in the Task state section. Verify: every test in `lifecycle-workers.test.ts` passes.

## 3. Edit guard

- [ ] 3.1 Add "the worker record can never be edited directly, at any stage" to `plugins/lifecycle/test/guard.test.ts`, then refuse `.pi/task/workers.json` in `src/guard.ts` and give it its own refusal reason in the extension. Verify: `guard.test.ts` passes.

## 4. Prompts

- [ ] 4.1 Add "the lead starts each worker role once and sends later work to the same thread" and "the babysitter sends behaviour fixes to the lead and starts no implementer" to `plugins/lifecycle/test/prompts.test.ts`, then update `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/babysitter.md`. Verify: `prompts.test.ts` passes.

## 5. Whole suite

- [ ] 5.1 Run `npm test` in `plugins/lifecycle` and the repository baseline checks from `docs/ci-baseline.md` that cover the plugin. Verify: all pass.
