# Tasks

## 1. Lead record

- [ ] 1.1 Write `plugins/lifecycle/test/lead.test.ts` with "the lead record round-trips and stays out of git", then add `plugins/lifecycle/src/lead.ts` with `readLead` and an exclusive-create `claimLead` for `.pi/task/lead.json` (design.md decisions 1 and 2). Verify: that test passes.

## 2. Edit guard

- [ ] 2.1 Add "the lead record can never be edited directly, at any stage" to `plugins/lifecycle/test/guard.test.ts`, then refuse `.pi/task/lead.json` in `src/guard.ts` and give it its own refusal reason in the extension's `tool_call` handler. Verify: `guard.test.ts` passes.

## 3. One lead per task

- [ ] 3.1 Write `plugins/lifecycle/test/lifecycle-lead.test.ts` with a fake pi that can load several sessions (different session ids, saved entries) in one temporary task worktree and drive `session_start`, `input`, `before_agent_start` and the `set_stage` tool. Add every test named in `specs/task-lead/spec.md` except the record round-trip. Verify: they fail before 3.3.
- [ ] 3.2 Add "a thread saved as lead whose first message was a brief takes the brief's role" to `plugins/lifecycle/test/lifecycle-role-recovery.test.ts`. Verify: it fails before 3.3.
- [ ] 3.3 In `plugins/lifecycle/extensions/lifecycle.ts`, implement the decision order of design.md decision 3 in the `input` handler, and the `# Role problem` section of decision 4 in `before_agent_start`. Verify: every test in `lifecycle-lead.test.ts` and `lifecycle-role-recovery.test.ts` passes.

## 4. Unbriefed children

- [ ] 4.1 In `plugins/lifecycle/test/lifecycle-workers.test.ts`, replace "a child thread without a brief, or outside a task worktree, is not checked" with "a child thread without a brief is refused in a task worktree" and "a child thread outside a task worktree is not checked", then make `createDecision` in `src/workers.ts` block a prompt with no brief (design.md decision 5). Verify: `lifecycle-workers.test.ts` passes.

## 5. Whole suite

- [ ] 5.1 Run `pnpm --dir plugins/lifecycle test`, `node plugins/lifecycle/bin/check-specs.mjs` for this change's scenarios, and `pnpm check`. Verify: all pass.
