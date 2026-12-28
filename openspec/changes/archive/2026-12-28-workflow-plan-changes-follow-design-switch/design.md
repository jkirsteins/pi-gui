## Context

`createUpdateEpicPlanTool` (`apps/desktop/electron/workflows/workflow-runtime.ts`) checks a change, always calls `ctx.ui.confirm`, and saves through `changeWorkflow`. It never reads the lead decision settings. The tool runs in the runtime process and reaches main over `runtime-bridges.ts`.

`decisionValues(caller)` gives a thread's raw values. It does not leave out a subtask lead: with the project default of `design` at "lead", a subtask lead that runs its own workflow also resolves to "lead". The lifecycle plugin applies that rule itself, and this tool is not in the plugin.

## Goals / Non-Goals

Goals: plan changes follow the existing `design` switch; every self-made change is a decision entry; each switch says what it covers.

Non-goals: a new decision type, switch or settings row; a change to `propose_epic_plan`; a change to the decision code of the lifecycle plugin; phone subtitles.

## Decisions

### 1. One rule in main says who decides plan changes

`decidesPlanChanges(state, ref)` in `apps/desktop/contracts/workflow-cards.ts` is false for a workflow subtask lead (`workflowLeadOf`), and else true when the thread's resolved `design` is "lead". The store calls it, and the bridge offers it as `decidesPlanChanges`. The tool, the agent instructions and `endingNotice` (through `WorkflowOwnerHost`) all use it, so the texts cannot disagree with the tool.

Alternative: read `decisionValues().design` in the tool. Rejected, because a subtask lead would then decide.

### 2. The tool

The checks run first, as today. Then:

- Not deciding: today's card, with `decisionType: "design"` added to its options, so a card of a subtask lead's own workflow follows the `design` row of the workflow above it (existing rule "One rule gives the decision type of every card"). `lead_decisions` is ignored.
- Deciding: `lead_decisions.design` needs non-empty `why`, `cost` and `impact`, else the call is refused. Then `changeWorkflow` gets the change together with `decisionEntryMessage("design", "workflow-lead", what, decision)`. It keeps its check against the statuses and nodes the tool saw. Main checks the rule again, saves the entry with the plan and posts it; the tool posts nothing. See "Review fix round 1".

`what` is one line: "Changed the <parent> workflow.", then "Count as done", "Drop" and "Add" when used, then each subtask whose edges changed or that is new ("X waits on Y." or "X waits on nothing."), then "Milestones: ..." when given.

`changeWorkflow` gives two reasons that say "while the card was open". With no card this is wrong, so they become "A subtask's status changed meanwhile." and "The plan changed meanwhile.". Two asserts in `workflow-plan.spec.ts` name the second text and change with it. The reply for the card path keeps its own "while the card was open".

### 3. Texts

- Tool description (static, so it covers both settings): on "Ask me", ask with `ask_user` first and the user approves on one card; on "Lead decides", decide and pass `lead_decisions.design`, with no card. The prompt snippet no longer says "after the user decided how".
- `workflowAgentInstructions` takes `decidesPlan` and picks the texts of the spec scenario.
- `endingNotice` takes the same value and picks its first sentence. The rest of the message stays.

### 4. Subtitles

`DECISION_DESCRIPTIONS` in `apps/desktop/contracts/lead-decisions.ts`, next to `DECISION_LABELS`, is the only source. `resolveDecisions` adds `description` to each row. Both lists draw it with the existing `settings-row__description` class. In the Decisions control it takes the full width of the row's grid, under the label and the choice. The labels are English-only constants today, so the subtitles are too.

| Switch | Subtitle |
| --- | --- |
| Other questions | Every question that fits no other row here. |
| Backlog and out-of-scope findings | Whether to file a backlog task, and what to do with findings outside the task. |
| Understanding | Whether the lead's summary matches what you want, before a design or a workflow plan. |
| Design and plan approval | Approving a design or a plan before the build, and changes to a running workflow's plan. |
| Contract changes | Changes to an approved design or plan during review. |
| Worker model switch | Moving a worker, such as the implementer or the reviewer, to another model. |
| Task kind switch | Switching a task between a Spec and a Plan before the build. |
| Skip local tests | Running no more tests on this computer for a task. GitHub CI still runs them. |
| Merge | Approving a task's pull request for the merge queue. |
| Done | Marking a task done, or ending it without a merge. |

## Tested before writing

In a throwaway clone with a rough version of this design:

- The no-card path, the refusals, the out of date save and the decision entry work in unit tests. In the real app the entry is drawn, no card shows, and the board gets the new row.
- The subtitles fit on both surfaces at the default window size. The Decisions control gets taller than its panel, and the panel scrolls.
- All other tests of `epic-workflow.spec.ts` and `lead-decisions.spec.ts` pass, except "a task worktree thread runs its project's epic as a workflow". That test also fails on `jk` without this change. No scenario of this change uses it.

## Risks / Trade-offs

- A workflow lead can drop or add subtasks with no question. The entry shows each change, and the user can switch back to "Ask me". A started lead costs money before the user reads the entry.
- A thread that already has `design` on "lead" gets the new behaviour with no notice. The subtitle says it.

## Review fix round 1

Both blocking findings are accepted. They have one cause: the tool in the runtime process decides and records, but main saves.

1. **The switch can change between the check and the save.** True. `changeWorkflow` checks statuses and the plan, not the rule.
2. **A saved change can end with no entry.** True. Only the runtime posts the entry, after main's reply. Posting from main right after the save is not enough: during a run pi holds such a note in memory (`_pendingCustomMessages`) until the turn ends, and `update_epic_plan` always runs during a run.

The fix:

- **Contract** (`contracts/workflows.ts`): `PlanChange` gets an optional `decision` (a `DecisionEntryMessage`). `WorkflowRecord` gets an optional `unpostedDecisions`, a list of `{ id, entry }`. `workflowView` leaves it out. The file version stays 1, because old files have no such field.
- **Tool** (`workflow-runtime.ts`): it sends the entry as `change.decision` and loses its `record` parameter. The first read of the rule stays; it picks the card or the no-card path.
- **Save** (`changeWorkflow` in `app-store-workflows.ts`): with `change.decision` it first asks `host.decidesPlanChanges(ref)` and refuses when that is false. The check and the save are in one synchronous step, as the status check is today. The entry goes into `unpostedDecisions` in the same write as the plan.
- **Post** (`postDecisions` in the same file): called after the save without waiting for it, and at the start of each runner pass, before leads start. It calls `host.appendNoteOnce(thread, id, note)` for each entry and removes the entry only on true. A failure is logged and the entry stays. An archived thread is skipped.
- **Driver** (`appendThreadNoteOnce` in `session-supervisor.ts`, passed on by `pi-sdk-driver.ts`, `process/protocol.ts` and `runtime-driver.ts`): it puts the id into the note's details as `noteId`. It answers true when the session's entries have that id. Otherwise it sends the note once per live session, tracked in a `WeakMap`, and answers whether the entry is there now. After a runtime exit that memory is gone, so the note is sent again; when the session file has it, it is not.

The entry shows at the end of the turn, as before. Clearing it from the file waits for the next pass, at most 60 seconds later.

Rejected: checking the rule again but still posting from the runtime (leaves finding 2); posting before the save (an entry could show for a change that was not saved); waiting for the end of the run (a busy thread would show the entry late).

Tested in the scratch clone on top of e6838134f: the refused save, the failed post with a retry under the same id, the driver against a real pi session (false during the run, true after it, one row after closing and opening), and the two Electron tests "on Lead decides a plan change shows a decision entry and no card in the app" and "the add card is shown and approved in the app". Not tested: killing the real runtime process at that moment.

`answer_subtask_question` posts its entry from the runtime in the same way and has the same gap. It is existing behaviour and not part of this change.

## Review fix round 2

Both blocking findings are accepted. No scenario and no requirement changes: the spec already says that an entry shows only after the change is saved, and that it stays saved until the session file has it.

1. **An entry can show for a plan that is not on disk** (rule 2). `saveWorkflows` in `app-store.ts` changes the records in memory first and then writes the file. A runner pass during the write posts the entry. A failed write is not needed: an app that stops at that moment has the same result. The review bar names it: "an entry shows for a change that was not saved".
2. **An entry lost at the end of a turn is not sent again** (rule 2). pi empties its queue before it writes the notes. The id stays in `sentNoteIds`, so the note is skipped until the session is opened again. This needs a failed write, but the plan is then changed with no card and no entry, which the review bar also names.

### Fix 1: write the records before posting

In `postDecisions` (`app-store-workflows.ts`):

- Return early when the thread is archived or `unpostedDecisions` is missing or empty.
- Then `await host.saveWorkflows(host.workflows())`, before the loop. There is no await between reading the workflow and this call, so the write has every entry the loop posts. Writes of one file run in order, so it also waits for a pending write.
- When this write fails, `postDecisions` rejects and posts nothing. The entry stays in memory and the next pass tries again. When the write works, the plan and the entry are both on disk.
- In `tickOnce`, catch and log this rejection with "[workflows] could not save a decision", so the pass goes on as before. The call in `changeWorkflow` has its catch already.

### Fix 2: send again when the session is idle

In `appendThreadNoteOnce` (`session-supervisor.ts`), send when `!sent.has(id) || !session.isStreaming`. pi writes its held notes before it goes idle, so a note that is still missing then was lost.

Call `session.sendCustomMessage` directly, with the same message as `appendThreadNote` and `noteId` in `details`, and `{ triggerTurn: false }`. Do not call `appendThreadNote`: it awaits before it sends, and two overlapping calls on an idle session would then add the note twice. Call `sent.add(id)` right after the send starts, before its promise is awaited. The `catch` that deletes the id goes away: an idle session sends again anyway.

### Tests

These are regression tests, not scenarios.

- `workflow-plan.spec.ts`, "a decision entry is posted only after a write that has it": the first write is held, a pass runs, and all writes then fail. No entry is posted and the file is unchanged. When writes work again, the next pass posts one entry, and the file has the changed plan and no unposted entry. Before the fix one entry is posted while the write is held.
- `custom-message-transcript.test.mts`, "a note whose write failed at the end of a turn is posted again once the thread is idle": a real pi session, with one injected error in `appendCustomMessageEntry` at the end of the turn. Two overlapping posts then both answer true, and the reopened session has one note. Before the fix both answer false. The fixture must also return the live session.

### The whole path, checked once

| Step | What can go wrong | Result |
| --- | --- | --- |
| Save | The write fails | The tool call fails. The plan stays changed in memory, as for a change approved on a card. The next pass writes it and then posts. No lead starts before a write works, because `startLeads` writes first. |
| Post | The runtime exits, or the send throws | The entry stays saved. The next pass posts it. |
| Post | Two posts overlap | The check and the send are one step, so the note is there once. |
| Post | The write at the end of the turn fails | Fix 2. The entry comes on the first pass that finds the thread idle. |
| Clear | The write fails, or the app stops | The file still has the entry. After a restart the session already has the id, so nothing is added and the entry is cleared. |

Not covered, and accepted:

- pi does not flush its session file to the disk after each line. A power loss can lose the last lines, as for every other message.
- If pi fails in the last cleanup of a run, it stays marked as running. The thread then needs a restart of its runtime, and the entry is posted after it.

Rejected: a list of written ids in memory, which has more state for the same result; undoing the records after a failed write, because other changes can already be on top; posting only while idle, because a busy thread would show the entry late.

## Review bar

What the checks prove:

- The unit scenarios run the real tool, the real `changeWorkflow` check and the real rule with fake threads. They prove who decides, that a refused or out of date change saves nothing and posts nothing, and the exact entry.
- The scenarios of fix round 1 prove that the rule holds at the save, and that a lost entry is posted later, once. The driver scenario uses a real pi session, because the fix rests on when pi writes a note to the file.
- The two Electron scenarios prove the path through the real bridge: switch in the Decisions control, tool call, saved plan, drawn entry, no card; and the ten exact subtitles on both surfaces.

What they leave out:

- The model is scripted, so no check proves that a real model gives good reasons or follows the new texts.
- A subtask lead that runs its own workflow is checked with a unit test only.
- No check kills a real runtime process between the save and the entry; the unit scenario fakes that failure.
- No check covers how the subtitles look. Look at both surfaces once, also in a narrow window.

A finding blocks when a plan changes with no card and no entry, an entry shows for a change that was not saved, a subtask lead decides, or starting a workflow shows no card.

## Size

The change has 17 scenarios, more than 12, but 7 of them exist today: a modified requirement must repeat its scenarios. Ten are new, three of them from review fix round 1. Keep it as one change: the subtitle of "Design and plan approval" is true only together with the new tool behaviour, and the subtitles are one list and two lines of drawing.
