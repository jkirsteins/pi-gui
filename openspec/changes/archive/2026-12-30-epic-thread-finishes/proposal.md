## Why

An epic's own thread had no way to end. On 2026-12-29 the user closed epic TASK-281. Its lead set the backlog task to Done and told the user three times that the epic was done, but the thread stayed "[Discuss] TASK-281 Performance" with its worktree until the user archived it by hand.

- **The tool existed.** `set_stage` with stage "done" and an outcome ends a thread from discuss and shows the Done card. The workflow agent's instructions never said to use it, so the lead ended the epic in words only.
- **Nothing gave the lead a turn.** pi-gui tells the workflow thread when a subtask ends without a merge, but not when one merges. When the last subtask merges, the thread gets no message, so its lead does not run.
- **pi-gui cannot judge the goal.** It knows the state of each subtask. It does not know whether the epic's goal is met: the user closed TASK-281 while two subtasks still counted as running and its final check was skipped.

A replay of the real thread at the user's message "We done here?" (Opus 5.5, the model that thread ran on) showed the lapse and the fix: with the old instructions the lead ended the thread in 8 of 13 runs and only said "yes, we're done" in the other 5; with the new instructions it ended the thread in 12 of 12. Five invented scenes did not show the lapse: with the old instructions the lead ended the thread in 31 of 33 trials. The replay uses a private transcript and is not in the repository.

The user asked for this change directly on 2026-12-30: a rule in the instructions, checked with evals. No backlog task is linked.

## What Changes

- **The workflow agent's instructions say how to finish the epic.** The epic is over when its goal is met and no subtask is left to run, or when the user says to close it. The lead then brings the backlog up to date and calls `set_stage` with stage "done". It never tells the user that the epic is done without that call. When the goal is not met, it says what is missing and leaves the thread open.
- **pi-gui tells the workflow thread once when every subtask is merged or skipped.** The message states only what the plan shows and says that the goal is for the lead to check. A subtask that ended without a merge does not count: the thread was told about it and still has to decide. A plan change that brings a subtask back makes the next such moment count again. An archived thread, and a thread whose own task is already done, are not told.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `epic-workflow`: two new requirements, for the message and for the instructions.

## Impact

- `apps/desktop/electron/workflows/app-store-workflows.ts`, `workflow-agent-prompt.ts`; `apps/desktop/contracts/workflows.ts` (one saved flag per workflow).
- Cost: one run of the lead at the end of each epic.
- A new live check: `plugins/lifecycle/test/live/epic-finish.live.mjs`. It passes with the old instructions too, so it guards against a regression and is not the proof of the fix.
