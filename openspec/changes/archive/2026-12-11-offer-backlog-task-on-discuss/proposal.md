## Why

Lifecycle work often starts without a Backlog.md task. Then the backlog has no record of the work, and related tasks are not linked to it. The user wants the lifecycle to offer to file a task, and to choose on a card whether to do it.

## What Changes

- When the lead first leaves discuss for design, `set_stage` shows a card if the project has a backlog and the task has no recorded backlog task and no recorded "declined" answer.
- The card has two options: file a backlog task, or continue without one.
- File a task: `set_stage` refuses and the stage stays discuss. The reply tells the lead to create the task with the full context, link it to related tasks, tell the user, and call `set_stage` again with `backlog_task`.
- Continue without one: the stage changes as normal. The task state records the answer, so the card is not shown again in this task.
- Card closed without an answer: the stage stays discuss.
- No card when the same call passes `backlog_task`, when a backlog task is already recorded, when the call ends the task with an `outcome`, or when the project has no backlog.
- `prompts/lead.md` (Discuss) and `prompts/backlog.md` describe the card and what to do after "file a task".

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backlog-task-link`: adds the offer to file a backlog task when the lead leaves discuss.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts` (`setStage`).
- `plugins/lifecycle/src/state.ts` (new `backlogOffer` field).
- `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/backlog.md`.
- New test file `plugins/lifecycle/test/backlog-offer.test.ts`, one new test in `plugins/lifecycle/test/prompts.test.ts`.
- No change for projects without a backlog, the epic workflow, or the backlog viewer.
