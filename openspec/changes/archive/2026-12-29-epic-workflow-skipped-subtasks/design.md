## Context

This design is written against `origin/jk` at `1cb40d46b`. The worktree is about 2164 commits behind it. The implementer merges `origin/jk` before any other step. All paths below are paths on `origin/jk`.

A subtask's status is `waiting`, `running`, `merged` or `failed`. The dependency, step, count and progress text rules live in Rust (`pi-client-core`). The desktop calls them through `pi-client-wasm`.

## Goals / Non-Goals

**Goals:** the 4 acceptance criteria of TASK-535.

**Non-Goals:** skipping a running subtask, undoing a skip within a run, writing to the backlog task, a skipped icon or count on the phone.

## Decisions

### 1. Rust core (`crates/pi-client-core/src/workflow_order.rs`)

- Add `NodeStatus::Skipped` and `NodeKind::Skipped`.
- `blocking` leaves out a dependency that is `Merged` or `Skipped`. `direct_blockers`, `is_queued` and `shared_blockers` use `blocking`, so they need no other change.
- `node_kind` maps `Skipped` to `NodeKind::Skipped`.
- `Counts` gets `skipped: u32`. `counts` fills it.
- `progress_text` adds " - <n> skipped" as the last part when n is above zero.

### 2. WebAssembly boundary (`crates/pi-client-wasm/src/thread_list.rs`)

- `status` maps `"skipped"`.
- `KINDS` gets `NodeKind::Skipped` at the end. The existing places must not move, because TypeScript uses the same places.
- `workflow_counts` returns `skipped` as the sixth number. `workflow_progress_text` takes `skipped` as the sixth argument.

### 3. Contracts (`apps/desktop/contracts`)

- `workflows.ts`: `WorkflowNodeStatus` gets `"skipped"`. `PlanChange` gets `readonly skip?: readonly string[]`.
- `changePlan` applies `skip`. Each ID must be a subtask of the workflow with status `waiting` or `failed`. The refusal reads "<ID> is <status>; only a waiting or failed subtask can be skipped."
- An ID named in `skip` and also in `satisfied` or `drop` is refused, like the existing check for `satisfied` and `drop`.
- An edge whose `task` is skipped, in this change or before, is refused with "<ID> is skipped, so it cannot wait on another subtask." An edge may wait on a skipped subtask.
- A skipped node gets status `skipped` and loses `error`. It keeps `lead`, `leadArchived` and `waitsOn`. So the steps and milestones do not move.
- `workflow-progress.ts`: `WorkflowNodeKind` and `KINDS` get `"skipped"` at the end. `WorkflowCounts` gets `skipped`.
- `workflow-board.ts`: `nodeState` returns the label "Skipped". A step is `complete` when every node in it is merged or skipped. `done` still counts merged nodes only. So a complete step can read "1 of 2 done" with a check. `attention` and `hasFold` do not change.

### 4. Runner (`apps/desktop/electron/workflows`)

- `subtaskResult` in `workflow-scheduler.ts` returns `skipped` for a saved `skipped`, whatever the lead's task state is. So a skip is final for the run, like a merge.
- `refreshResults` reads only running and failed subtasks, so it already leaves a skipped one alone. `archiveFinishedLeads` handles only merged and failed subtasks, so it does not touch the lead of a skipped one. Do not change either.
- `nextStarts` uses the core's blocking rule. It needs no change.

### 5. Tool and card (`workflow-runtime.ts`)

- `update_epic_plan` gets the parameter `skip`: "Waiting or failed subtasks to leave out of this run. They stay on the board as Skipped, count as neither done nor failed, and no longer block. Their backlog tasks stay open." Read it with `parseIds`, like `drop`.
- The tool description names skipping next to counting as done.
- `cardMessage` lists a skipped subtask in neither the table nor "Done already". When there is one, it adds the line "Skipped: <IDs>." after "Done already". The new plan's skipped subtasks are in that line.
- The change card gets the line "Skip: <IDs>." next to "Count as done" and "Drop". `planChangeText` gets the same line for a change that the thread decides itself.
- The stale check in `changeWorkflow` compares every status with the one the card showed. It covers `skip` with no change.

### 6. Agent wording

- `app-store-workflows.ts`: the message about a failed subtask also says what `skip` does. The start of that sentence stays, so the thread asks with `ask_user` first, or decides itself on "Lead decides".
- `workflow-agent-prompt.ts`: add one line on skipping. It says that `skip` in `update_epic_plan` leaves a waiting or failed subtask out of this run without counting it as done, and that its backlog task stays open. When the user decides plan changes, it also says to ask with `ask_user` first.

### 7. Board view

- `workflow-board.tsx`: `StatusIcon` gets a `skipped` case: a muted circle outline with a short horizontal line in it. The summary gets "<n> skipped" after "<n> failed".
- `workflows.css`: the ID and name of a skipped row use the same muted style as a done row.

### 8. The phone gets a skipped row as `waiting`

`BoardNodeKind` in `pi-remote-protocol` has no fallback for an unknown value. A new value would make an installed phone app fail to read the whole message. So `BOARD_KINDS` in `phone-projection.ts` maps `skipped` to `Waiting`. The desktop writes the row's label, so the phone still shows "Skipped". The sidebar text on the phone also comes from the desktop, so it includes "<n> skipped".

The cost: the phone's board shows the waiting icon, has no skipped count, and does not show a step with a skipped subtask as complete. A real phone kind needs a new protocol version and an app release. That is a separate task.

### 9. Parity digests

`thread-list-parity.spec.ts` hashes the counts object. Its digests must not be recorded again. The new `skipped` field would change them. So that test leaves `skipped` out of the counts it hashes. Its generated states have no skipped subtask.

## Spikes

No spike was run. These points come from reading `origin/jk`: `BoardNodeKind` has no `serde(other)`; the parity test puts `counts` in the hashed result; `refreshResults` and `archiveFinishedLeads` filter by status.

## Review bar

The checks prove the plan change rules, the start and result rules, what is saved over two runner runs, the counts and texts, the agent texts, the phone's row, and that the app shows the row, icon and summary after a real approval. They do not prove the look of the icon, the colors, the iOS app, or that the model picks `skip` at the right time. That is an accepted risk.

## Risks / Trade-offs

- An older app version that opens a workflow with a skipped subtask treats it as not merged. Subtasks that wait on it stay blocked there. Nothing is lost.
- A failed lead whose archive had not run yet at the time of the skip stays unarchived. The user can archive it by hand.
