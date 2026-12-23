## Context

See proposal.md for why. The code this change touches, as it is today:

- `plugins/lifecycle/src/stages.ts`: `transitionError(from, to)` allows going back and going forward one stage at a time. Otherwise it returns `Cannot go from <from> to <to>: the next stage is <next>.`
- `plugins/lifecycle/extensions/lifecycle.ts`, `setStage`: with no outcome, it returns `transitionError` at once when that is set. Later, a forward move runs `scriptGate`. For done that is `merged(root, exec)` from `src/gates.ts`, which runs `gh pr view --json state,number` and passes only on `MERGED`. The rest of the done path (Done card, final state write, lead title, `finishBacklogTask`, task-done event) does not look at the stage the task came from.
- `plugins/lifecycle/src/roles.ts`, `sessionName`: a lead in done with no outcome is titled `[Merged] ...`.

## Goals / Non-Goals

Goals: everything in proposal.md.

Non-goals: other stage moves; the gates into monitor and the close gate; how checks run; the checks waiver; the epic workflow; the rescue hatch (backlog TASK-366); a check that the pull request was merged into the task's base branch (see Risks).

## Spikes

All spikes ran on 2026-12-17 in `/tmp/early-merge-spike`, with Node and the plugin of this worktree. Each made a git worktree, put a fake `gh` first on `PATH`, loaded the extension with a fake `pi` and a lead context, and called `set_stage`.

| #   | Spike                                                                                                                                                                                               | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Today's code. Stage review, then pr, with `gh` reporting MERGED. Called `set_stage` into monitor, into done, and into done with `outcome: "completed"`. Then stage review with `gh` reporting OPEN. | Reproduces the bug. From review: monitor fails (review log, uncommitted work), done gives `Cannot go from review to done: the next stage is monitor.`, completed gives `The pull request is merged. Use set_stage with done without an outcome instead.` From pr, done gives `Cannot go from pr to done: the next stage is review.` With OPEN the done message is the same as with MERGED.                                                                                    |
| 2   | A copy of the plugin with decision 1 applied, a linked backlog task TASK-77 and fake backlog tools. Stage review and pr with MERGED, and review with OPEN.                                          | From review and from pr: card `PR #5 merged. Mark t done?`, reply `Script gate into done: passed.`, `The user approved Done.`, `Stage is now done.`, `Backlog task TASK-77: set to Done with a final summary.`, task-done line. State: stage done, no outcome. Title `[Merged] TASK-77: t`. `task_edit` got `{"id":"TASK-77","status":"Done",...}`. With OPEN: the old message, stage stays review. So decision 1 alone is enough; the rest of the done path needs no change. |

## Decisions

1. **One exception in `setStage`, nothing else.** In the no-outcome branch, replace

   ```ts
   const skip = transitionError(current.stage, target);
   if (skip) return text(skip);
   ```

   with

   ```ts
   const skip = transitionError(current.stage, target);
   const mergedEarly =
     skip !== undefined &&
     target === "done" &&
     (current.stage === "review" || current.stage === "pr") &&
     (await merged(root, exec)).ok;
   if (skip && !mergedEarly) return text(skip);
   ```

   `merged` is already imported in this file. After this, the call is a normal forward move into done: `scriptGate` runs `merged` again and the rest of the path is the one monitor uses. The second `gh` call is cheap and keeps one code path. `transitionError` and `stages.ts` do not change, so every other move keeps its rule and message.

2. **Same "merged" as monitor -> done.** The exception uses the existing `merged()` gate. It checks only that `gh pr view` for the branch reports MERGED, as the move from monitor does today.
3. **No instruction change.** `prompts/lead.md` already says: "When the pull request is merged, by you or by the user, ... call `set_stage` with `stage: "done"`, no outcome and a `summary`". That now works from review and pr too.

## Tests

One new file, `plugins/lifecycle/test/lifecycle-early-merge.test.ts`. Its `setUp(stage, prState)` follows `test/lifecycle-backlog-close.test.ts`:

- a git repo with a `backlog/config.yml` and a worktree on branch `pi/early` with `openspec/config.yaml`;
- `writeState(wt, { stage, taskName: "ship it", backlogTask: "TASK-77" })`;
- a fake `gh` that prints `{"state":"<prState>","number":21,"isDraft":true,"url":"https://example.invalid/pull/21"}`; for `prState` "none" it prints `no pull requests found for branch "pi/early"` to stderr and exits 1, as `test/lifecycle-done-approval.test.ts` does;
- a fake `pi` whose `setSessionName` stores the name and whose `events.emit` records events;
- a lead context with `hasUI: true`, `ui.select` that records each title and answers `"Done, keep open"`, `tools` with `mcp__backlog__task_view` and `mcp__backlog__task_edit`, and `executeTool` that records calls, returns `Status: To Do` for the view and success for the edit.

Each test calls `set_stage` with `{ stage: "done", summary: "Merged early." }`.

- "a task in review or pr whose pull request is merged ends as merged": loops over stage review and stage pr, each with a fresh `setUp` and MERGED. For each stage, assert one card whose first line is `PR #21 merged. Mark ship it done?`; state stage `done` and `outcome` undefined; session name `[Merged] TASK-77: ship it`; a `task_edit` call with `id: "TASK-77"` and `status: "Done"`; exactly one emitted `pi-gui:task-done` event with data `{ sessionId: "lead-1" }` (the context's session id); reply contains `Stage is now done.`
- "a task in review whose pull request is not merged is still refused done": for OPEN, for CLOSED and for "none" (no pull request), stage review. Assert the reply equals `Cannot go from review to done: the next stage is monitor.`; no card; no backlog tool call; no `pi-gui:task-done` event; `readState` equals the state before the call.

## Risks / Trade-offs

- The base branch is not checked. A pull request merged into another branch counts as merged, as it does from monitor today. Checking it only here would make the two paths differ; checking it on both is a separate change.
- A call from review or pr with an unmerged pull request now runs `gh` once before it is refused. The reply is unchanged.

## Review bar

The scenario checks prove: from review and from pr with a merged pull request, `set_stage done` with no outcome shows the Done card, ends the task as done with no outcome, titles the lead `[Merged]` and sets the linked backlog task to Done; it emits the task-done event once; from review with an open, closed or missing pull request the call is refused with the old message and changes nothing.

They leave out, as an accepted risk: the purple sidebar badge in the real Electron app (it follows the done stage with no outcome, which the checks prove, and its code does not change); real GitHub and real backlog MCP calls (both are faked); the refusal from pr with an unmerged pull request (same code path as from review).
