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
- Deciding: `lead_decisions.design` needs non-empty `why`, `cost` and `impact`, else the call is refused. Then `changeWorkflow` saves, with its existing check against the statuses and nodes the tool saw. Only after `saved: true` the tool posts `decisionEntryMessage("design", "workflow-lead", what, decision)` with `pi.sendMessage`, as `answer_subtask_question` does.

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

## Review bar

What the checks prove:

- The unit scenarios run the real tool, the real `changeWorkflow` check and the real rule with fake threads. They prove who decides, that a refused or out of date change saves nothing and posts nothing, and the exact entry.
- The two Electron scenarios prove the path through the real bridge: switch in the Decisions control, tool call, saved plan, drawn entry, no card; and the ten exact subtitles on both surfaces.

What they leave out:

- The model is scripted, so no check proves that a real model gives good reasons or follows the new texts.
- A subtask lead that runs its own workflow is checked with a unit test only.
- No check covers how the subtitles look. Look at both surfaces once, also in a narrow window.

A finding blocks when a plan changes with no card and no entry, an entry shows for a change that was not saved, a subtask lead decides, or starting a workflow shows no card.

## Size

The change has 14 scenarios, more than 12, but 7 of them exist today: a modified requirement must repeat its scenarios. Seven are new. Keep it as one change: the subtitle of "Design and plan approval" is true only together with the new tool behaviour, and the subtitles are one list and two lines of drawing.
