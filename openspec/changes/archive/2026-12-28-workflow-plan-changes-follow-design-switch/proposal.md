## Why

A user can set "Design and plan approval" to "Lead decides", but a change to a running workflow's plan still always asks the user. The epic then stops until the user answers a card. The switches also do not say what they cover, so the user cannot tell which one to set.

No backlog task is linked.

## What Changes

- `update_epic_plan` follows the "Design and plan approval" switch of the workflow thread.
  - On "Ask me" it shows the same card as today.
  - On "Lead decides" the workflow lead gives why, cost and impact. The change is saved with no card, and a decision entry in the thread says what changed.
- A subtask lead still never decides, also when it runs a workflow of its own.
- The texts the workflow lead reads (tool description, replies, instructions, the message about a failed subtask) match the switch.
- Each of the ten switches gets a subtitle, on the Settings page and in the thread's Decisions control:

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

Starting a workflow (`propose_epic_plan`) always shows its card, as today.

## Left out

- **Subtitles in the phone app.** The phone gets its rows over the remote protocol, so this needs a protocol, core and iOS change. It comes back when the user wants the subtitles on the phone.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: plan changes follow the switch, and the texts for the workflow lead match it.
- `lead-decisions`: each type has a subtitle on both desktop surfaces.

## Impact

- `apps/desktop/electron/workflows/` (tool, instructions, failed-subtask message), one new bridge call in `runtime-bridges.ts` and `main.ts`, one shared rule in `contracts/workflow-cards.ts`.
- `apps/desktop/contracts/lead-decisions.ts` and the two switch lists in `apps/desktop/src/features/`.
- No saved data, protocol, plugin or phone change. A thread already on "Lead decides" for this type starts to change its workflow plan without a card once this ships.
