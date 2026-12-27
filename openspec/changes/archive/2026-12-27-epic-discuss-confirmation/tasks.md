## 1. Test harness

- [ ] 1.1 In `plugins/lifecycle/test/support/harness.ts`, add `toolCall(toolName, input)`, which runs every `tool_call` handler with `{ toolName, toolCallId: "c", input }` and returns the last block decision, and `toolResult(toolName, input, details = {})`, which runs every `tool_result` handler with `{ toolName, toolCallId: "c", input, details, isError: false, content: [] }`.
- [ ] 1.2 Make the host's policy answer changeable after start: add `setWorkflowThread(value: boolean)`, which changes the `workflowThread` the `pi-gui:decision-policy` answer returns.

## 2. Block the plan tool without an understanding

- [ ] 2.1 Write the test "the plan tool is blocked until the understanding is confirmed" in `plugins/lifecycle/test/epic-confirmation.test.ts`.
- [ ] 2.2 In the `tool_call` handler of `plugins/lifecycle/extensions/lifecycle.ts`, add the case for `propose_epic_plan` (design.md, decision 1). Run the test, commit with the change folder, push.

## 3. Confirm in discuss

- [ ] 3.1 Write the test "a confirmed understanding in discuss is stored and the stage stays discuss".
- [ ] 3.2 In `setStage`, add `confirmingInDiscuss` (design.md, decision 2). Use `leavingDiscuss || confirmingInDiscuss` for the `understanding` decision in `needed`, the no-UI refusal and the card block. The card block now runs outside `if (forward)` for `confirmingInDiscuss`; keep its texts. Leave the `set_stage` parameter descriptions unchanged. Run the test, commit, push.

## 4. Workflow thread name

- [ ] 4.1 Write the tests "a running workflow thread that confirms is named by its task without a stage tag" and "an approved plan card names the thread by its task without a stage tag".
- [ ] 4.2 Change `nameLead` and its three callers (design.md, decision 3). Add the `tool_result` case for `propose_epic_plan`: `place ??= await locate(ctx)`, return unless active, then `nameLead(place, (await askPolicy(pi.events, ctx.sessionManager.getSessionId())).workflowThread)`. Run the tests and the existing `discuss-title.test.ts` and `roles.test.ts`, commit, push.

## 5. Lead instructions

- [ ] 5.1 Write the test "the lead confirms an epic's understanding before the workflow plan" in `plugins/lifecycle/test/prompts.test.ts`.
- [ ] 5.2 In `plugins/lifecycle/prompts/lead.md`, add to the Discuss section, after the line about the understanding card: "- When the work becomes an epic, confirm the understanding of the whole epic first: call `set_stage` with `stage: "discuss"`, a short `task_name` and the summary as `understanding`. The user confirms it on the same card, and the stage stays discuss. Then file the backlog parent task with the slices as subtasks and call `propose_epic_plan`. `propose_epic_plan` is refused until the understanding is confirmed." Run the test, commit, push.

## Review fix round 1

Both findings are accepted under rule 3 (a check misses a failure inside the review bar). Only tests change. No scenario text and no `Verified by` command changes, so the contract is unchanged.

- [x] R1.1 (rule 3, finding 1: run-start naming of a workflow thread is not checked). In `plugins/lifecycle/test/epic-confirmation.test.ts`, test "a running workflow thread that confirms is named by its task without a stage tag": in the `run` helper, after `await h.call("set_stage", EPIC);`, store `const after = h.name();`, then call `h.rename("Renamed by hand");` and `await h.beforeAgentStart();`, and return `{ before, after, nextRun: h.name(), state: h.state() }`. Add `assert.equal(workflow.nextRun, "TASK-470: Epic X");` after the `workflow.after` assertion. Why it fails before the fix: with `nameLead(place, false)` in `before_agent_start`, the next run renames the thread to "[Discuss] TASK-470: Epic X". The designer ran this in a scratch copy: exit 1 with the mutation, exit 0 on the real code. No product code changes.
- [x] R1.2 (rule 3, finding 2: the prompt check does not check the order). In `plugins/lifecycle/test/prompts.test.ts`, test "the lead confirms an epic's understanding before the workflow plan": after the `for` loop, add:
  ```ts
  const confirm = line.indexOf("confirm the understanding of the whole epic first");
  const file = line.indexOf("Then file the backlog parent task");
  const plan = line.indexOf("call `propose_epic_plan`");
  assert.ok(confirm !== -1 && file > confirm && plan > file, "order: confirm, then file, then plan");
  assert.doesNotMatch(line.slice(0, confirm), /file|backlog|subtask/i);
  ```
  Why it fails before the fix: a line that tells the lead to file the parent and subtasks before the confirmation puts "file" before the confirm phrase, or drops the "Then file" sentence. The designer ran both mutations in a scratch copy: exit 1 for each, exit 0 on the real `lead.md`. `lead.md` does not change.
- [x] R1.3 Run both commands from the scenarios, then commit and push.
