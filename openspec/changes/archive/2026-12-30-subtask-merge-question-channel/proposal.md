## Why

Every question of a subtask lead goes to the workflow thread, where the user or the workflow lead answers it. A merge does not. The lifecycle plugin has a branch for subtask leads that puts their pull requests in the merge queue without a question, because starting the workflow counted as approval for every merge (decided on 2026-12-10, change `workflow-thread-single-entry-point`). The "Merge" setting of the workflow thread therefore did nothing for subtasks: a user with "Ask me" was not asked.

The user reverses that decision: a subtask's merge uses the normal question channel, with no code for workflows apart from making the workflow lead the one who gets the question. No backlog task is linked.

## What Changes

- **BREAKING**: a subtask lead with a ready pull request offers the same merge card as every other lead. The card goes to the workflow thread like its other cards. On "Ask me" for Merge the workflow lead puts it to the user in its own words. On "Lead decides" the workflow lead answers it.
- Nothing joins the merge queue before a Merge answer. The queue's own rules do not change: it merges only after the required checks passed.
- The answer says whether an agent decided it. The plugin stores that with the approval.
- The user's Merge answer also approves Done, as for other leads. The workflow lead's answer does not: the Done card follows, by the "Done" setting. The merge notice still tells the user about a merge they did not approve.
- An answer to the merge card in free text approves nothing and now reaches the lead. Before, it was dropped without a word.
- After a subtask leaves the merge queue, its merge card comes back and says so. Before, no card came and the subtask stopped.
- The branch for subtask leads and the "standing approval" texts are removed.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: a subtask lead asks before it merges. The rule that its pull request joins the queue without a card is removed.
- `task-stages`: only a user's Merge choice approves Done. The merge check command and the return of the card have no exception for subtask leads.
- `desktop-notifications`: the merge notice depends on who approved the merge, not on the kind of thread.
- `role-instructions`: the subtask lead's instructions describe the merge card.
- `user-questions`: an agent's answer to a choice is marked, also after a restart.

## Impact

- `plugins/lifecycle`: `extensions/lifecycle.ts`, `src/state.ts`, `src/card-body.ts`, `src/merge-notice.ts`, `prompts/workflow-lead.md`.
- `packages/session-driver`, `packages/pi-sdk-driver`: one optional field on the answer and on its record.
- `apps/desktop/electron/workflows`: sets the field; two sentences of the workflow agent's instructions.
- A user on "Ask me" gets one question per subtask merge. "Merge" on "Lead decides" avoids that.

## Out of scope

- Merging without any question (TASK-260), and changes to the merge queue.
- Keeping a merge card open when its lead starts a new run. It closes and comes back when the run ends, as for other leads.
- Subtasks already in the merge queue at the update. Their saved approval has no mark, so it stays valid and approves Done as before.
