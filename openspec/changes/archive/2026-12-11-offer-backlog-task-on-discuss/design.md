## Context

`set_stage` in `plugins/lifecycle/extensions/lifecycle.ts` already shows cards (plan approval, design approval). `hasBacklog(dir)` in `src/backlog.ts` tells whether the primary checkout has a Backlog.md backlog. The task state in `src/state.ts` already stores `backlogTask` and other one-time answers such as `archiveOffer: "kept"`.

## Decisions

### The card is a select card, not a confirm card

`ctx.ui.confirm` returns only `true` or `false`, so a closed card looks the same as "No" (checked in the existing `backlog_init` and design approval handlers, which treat any `false` as a refusal). The user wants "closed" and "No" to act differently. So the card uses `ctx.ui.select` with two options, like the lifecycle setup offer (`offerSetup`). `select` returns `undefined` when the card is closed.

- Title (first line): `File a backlog task for "<task name>"?`
- Context (after a blank line, as in `questionTitle` in `src/ask.ts`): one short paragraph. It says the work has no backlog task, and that the lead will create one with the context from the conversation and link it to related tasks.
- Options, in this order: `File a backlog task` and `Continue without one`.
- The call passes `{ signal }`, so the card closes when the run is stopped.

### When the card shows

All of these hold:

- The call is not a closing call (no `outcome`).
- `current.stage` is `discuss` and `target` is `design`.
- `hasBacklog(place.checkout.primary)` is true at call time. It is read fresh, because `backlog_init` can create a backlog during discuss.
- `next.backlogTask` is unset. This covers both a recorded task and one passed in the same call.
- `current.backlogOffer` is not `"declined"`.

The check runs inside the `forward` branch, after the script gate into design passes (today there is none) and before the state is written. Both Spec and Plan tasks go through the same path.

### Answers

- `File a backlog task`: return without writing state. Reply text, in this order:
  1. `The user wants a backlog task for this work. Stage stays discuss.`
  2. Search the backlog for related tasks with `task_search` / `task_list`.
  3. Create the task with `task_create`, with the full context from the conversation: what, why, the decisions made, and the scope.
  4. Link it. If this work unblocks a task X, add the new task's ID to X's `dependencies` with `task_edit` (keep X's existing dependencies). Name every other related task in a `Related tasks:` line in the new task's description.
  5. Tell the user the new task's ID and its links.
  6. Call `set_stage` again with `stage: "design"` and `backlog_task` set to the new ID.
- `Continue without one`: set `next.backlogOffer = "declined"` and go on as normal. The stage becomes design.
- `undefined` (closed): return `The user closed the backlog task card without an answer. Stage stays discuss. If a reply from them follows as a message, act on that reply. If none follows, end your turn and wait for them.` Nothing is written.

### How links are expressed

Backlog.md has `dependencies` (task IDs that must be done first) and `references` (free strings). There is no "related" field (checked with `backlog task edit --help`). So:

- "This work unblocks X": X depends on the new task. This uses the field Backlog.md already uses for ordering, and `task_list ready` then shows X as blocked.
- "Merely related": a `Related tasks: TASK-12, TASK-30` line in the new task's description. It carries no ordering meaning.

### State field

`TaskState.backlogOffer?: "declined"`. `readState` keeps it only when the raw value is `"declined"`, like `archiveOffer`. It is never cleared, so going back to discuss and leaving again shows no card.

## Spikes

- `backlog task edit --help` (Backlog.md CLI on this machine): has `--depends-on`/`--dep`, `--ref`/`--add-ref`, `--doc`. No related-task field. Result recorded above.
- Read `ctx.ui.confirm` call sites and `offerSetup` in `extensions/lifecycle.ts`: `confirm` gives a boolean. `ask_user` already relies on `select` giving `undefined` when the card is closed (`answerText` in `src/ask.ts`). Result recorded above.
- Searched `plugins/lifecycle/test/` for tests that create `backlog/config.yml` in the primary checkout of a lifecycle test project: only `backlog.test.ts`, which tests `setUpBacklog` and never calls `set_stage`. So no existing `set_stage` test meets the new card.

## Risks

- A thread without UI gets no answer from the card, so the stage stays discuss. The design approval card has the same limit. Leads run in pi-gui, which has a UI.
