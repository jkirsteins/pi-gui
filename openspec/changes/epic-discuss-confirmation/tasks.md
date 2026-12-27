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
