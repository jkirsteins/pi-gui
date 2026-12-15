## Why

Today the lead leaves discuss as soon as it thinks the requirements are clear. The user first sees the shape of the work on the design approval card, after a designer has already spent effort on it. A short, plain restatement of the request, plus how it will be proven, confirmed by the user before design starts, catches misunderstandings while they are cheap. This serves epic TASK-305: the right design first, fewer review rounds. Backlog task: TASK-305.12.

## What Changes

- `set_stage` gets a new parameter, `understanding` (markdown). A move from discuss to design needs it. Without it, the call is refused and nothing changes.
- On that move, the plugin shows the user a card. Its question is "Does this capture what you want?". Its body is the `understanding` text. Its options are "Yes, that's right" and "No, needs changes".
- Only "Yes, that's right" moves the task to design. Then the plugin stores the text in the task state as `understanding`.
- "No, needs changes", a typed reply, or a closed card keeps the stage at discuss and stores nothing. The reply tells the lead to revise the summary and call `set_stage` again.
- A thread with no UI is refused before any card, like `switch_task_kind`.
- The backlog task card, when it shows, comes first. A "Continue without one" answer is kept even when the understanding is not confirmed in the same call.
- A designer thread gets the stored text word for word in its system prompt, under its own heading, on every run. The lead cannot leave it out or change it.
- The lead's instructions describe the summary's shape: who it is for, the goal, 3 to 5 behaviour bullets, a "Not changing" line, a "Why" line, a Mermaid diagram (or one line saying none would help), and a Validation section with 2 to 4 plain checks. It applies to Spec and Plan tasks. The workflow lead's instructions say this card also goes to the user in the workflow thread.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-stages`: leaving discuss needs the user's confirmed understanding.
- `backlog-task-link`: the backlog task card comes before the understanding card, and its decline is kept.
- `role-instructions`: the designer gets the confirmed understanding word for word, and the lead's prompts describe the summary and its card.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts` (`setStage`, the `set_stage` tool description, `before_agent_start`).
- `plugins/lifecycle/src/state.ts` (new `understanding` field).
- `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/workflow-lead.md`.
- New test file `plugins/lifecycle/test/understanding.test.ts`. New tests in `test/backlog-offer.test.ts` and `test/prompts.test.ts`. Existing tests that move a task from discuss to design pass an `understanding` and answer its card.
- Out of scope: the Intent tab that will show the stored summary (TASK-244.4), the improved card UI (TASK-342), and any link between scenarios and the Validation bullets.
