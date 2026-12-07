## Why

A finished task that reached its goal without merging code (an investigation, a successful spike) can today only end as "closed", which shows a red "Done" badge, as if it had failed. On top of that, the user is asked twice at the end: a "Close without merging" confirm card, then the "Task done. Archive this thread?" card. The user wants one ask at the end and a badge that says how the task ended.

## What Changes

- A task can end in three ways, each with its own lead title tag and sidebar badge:

  | How the task ended                            | `set_stage` call                                  | Lead title        | Badge           |
  | --------------------------------------------- | ------------------------------------------------- | ----------------- | --------------- |
  | Pull request merged                           | `stage: "done"`, no outcome (merged gate)         | `[Merged] <task>` | purple "Merged" |
  | Goal reached, nothing merged                  | `stage: "done"`, `outcome: "completed"`, `reason` | `[Done] <task>`   | green "Done"    |
  | Dropped, cancelled or failed proof of concept | `stage: "done"`, `outcome: "closed"`, `reason`    | `[Closed] <task>` | red "Closed"    |

- New outcome `completed` with the same preconditions as `closed` (reason required, only with stage done, no open or merged pull request).
- **BREAKING** (behaviour): `set_stage` with an outcome no longer shows a confirm card. The lead moves the task to done on its own; the archive card stays the only ask.
- The lead can switch a finished task between the three endings by calling `set_stage` done again; the outcome, title and badge follow, and the task-done signal is not sent again.
- The red badge reads "Closed" instead of "Done". A new purple `--merged` theme token drives the "Merged" badge.
- A "[Merged]" row counts as finished in the sidebar status marks, like "[Done]" and "[Closed]".
- The lead prompt and the `set_stage` tool description explain the three endings and no longer mention a confirm card.

Out of scope: archive card text or behaviour, migrating existing threads (old merged tasks titled `[Done]` stay green), other badge colours.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-stages`: lead naming at done; ending without merging as completed or closed with no confirm card; switching between endings; outcome persistence for both values.
- `task-archive`: the offer applies to completed tasks too; a closed lead's badge reads "Closed".
- `sidebar-stage-badge`: new purple Merged badge and `--merged` token; the closed badge reads "Closed".
- `sidebar-child-activity`: "[Merged]" rows skip the waiting mark like other finished rows.
- `role-instructions`: the lead picks the ending itself, without asking, and reports how the task ended.

## Impact

- `plugins/lifecycle/src/state.ts`, `src/roles.ts`, `extensions/lifecycle.ts`, `prompts/lead.md`, and tests under `plugins/lifecycle/test/`.
- `apps/desktop/contracts/theme.ts`, `src/features/threads/stage-title.ts`, `sidebar.tsx`, `thread-groups.ts`, `src/styles/sidebar.css`, and tests under `apps/desktop/tests/`.
