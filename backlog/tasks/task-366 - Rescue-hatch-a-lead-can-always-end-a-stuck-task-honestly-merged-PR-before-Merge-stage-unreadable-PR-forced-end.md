---
id: TASK-366
title: >-
  Rescue hatch: a lead can always end a stuck task honestly (merged PR before
  Merge stage, unreadable PR, forced end)
status: To Do
assignee: []
created_date: '2026-12-13T19:11:31Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/src/stages.ts
  - plugins/lifecycle/src/gates.ts
  - plugins/lifecycle/src/push-guard.ts
  - plugins/lifecycle/src/state.ts
  - plugins/lifecycle/src/task-done.ts
  - plugins/lifecycle/src/backlog.ts
  - plugins/lifecycle/prompts/lead.md
priority: high
type: bug
ordinal: 441000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why

A lead task can get stuck before Done with no legal way out. The thread then shows a spinner and its old stage forever, the backlog task stays In Progress, the workers are never stopped, and the archive card never comes. The user cannot tell a shipped task from an abandoned one. Today the lead can only say "archive it from the sidebar".

### Seen on 2026-12-13 (ragetetris, thread "iPhone wrapped results")

- Worktree: ~/Library/Application Support/pi/worktrees/ragetetris/when-we-end-the-ga-15a310 (older layout: state in .pi/task/state.json).
- State: stage "review", change "match-wrapped-results", approvedSpec set. Every BLOCKING line in the review log is [x].
- PR #6 (base main) was merged at 2026-12-13T18:54:28Z while the task was still in review. Vercel succeeded, TestFlight built. The work shipped.
- The user said "mark this task as done and we're done". The lead called set_stage done and was refused. It then told the user the tracker "will keep showing this task as review" and to archive it.

### Why every path is closed (plugins/lifecycle)

1. done without an outcome from review: transitionError (src/stages.ts) allows forward moves of one stage only, so the task must enter monitor first.
2. review -> monitor: monitorEntry (src/gates.ts) calls pushedState, which fails when the PR state is not OPEN. It also re-runs every scenario check on the final code. Here two failed: a flaky simulator test, and a screenshot check that broke because merging main changed iPhone files after the screenshots were taken.
3. done with outcome completed or closed: closable (src/gates.ts) refuses a MERGED PR with "Use set_stage with done without an outcome instead". That sends the lead back to path 1.
4. Nothing can be fixed and pushed either: the push guard (src/push-guard.ts) blocks pushes to a branch whose PR is merged. No role may edit the task state.json.

The same hole opens from any stage from discuss to review once the PR is merged outside monitor: the user merges on GitHub, another tool merges, or the user merges a ready PR before the lead moves on. Other stuck states without a way out: gh cannot read the PR state (expired auth, renamed or deleted repo, network). Then closable refuses with "could not be read" and merged refuses with "state: unknown".

### Only workaround today

The user edits the task state.json by hand and sets "stage" to "monitor". Then the lead calls set_stage done. monitor -> done runs only the merged gate. This is undocumented, error-prone, and skips the backlog upkeep note about what was skipped.

## Proposed design

### A. Merged shortcut

When gh reports the PR as MERGED, set_stage done without an outcome is accepted from any stage (discuss to monitor). Only the merged gate must pass. Reason: a merged PR is the ground truth. The skipped gates exist to protect a merge that already happened, so re-running them cannot protect anything. They can only keep the task stuck.

Gates were still skipped, so the user confirms on a card. Example title: "End as merged: <task>?". The body lists the stage the task was in, the skipped gates with their current failures (computed for information, not blocking), and any open BLOCKING review findings.

### B. Forced end for every other stuck state

set_stage done gets a new parameter, working name "force: true", with an outcome (completed or closed) and a required reason. The gates run for information only and their results are shown on a confirm card. Only the user's confirm on that card ends the task. A closed card or a typed reply means not approved, and nothing is written. Like every card, it cannot be answered by the epic workflow lead, and a message from another thread does not count as approval. A forced end can record "merged" only when gh reports MERGED (that is path A).

### C. The rest of Done happens as usual

nameLead gives [Merged], [Done] or [Closed]. The dock and sidebar badge update. TASK_DONE_EVENT fires once, so the workers stop and their scheduled tasks complete. finishBacklogTask runs with the ending. The archive card is offered. An epic workflow counts a rescued merge as merged. The task state records how it ended, for example rescued: { from: <stage>, skipped: [gate names], at }. The summary or archive card shows "Ended with the rescue hatch from <stage>; skipped: ...".

### D. No more dead-end refusals

These refusal texts name the hatch, so the lead offers it instead of telling the user to archive: monitorEntry or pushedState with a merged PR, closable with a MERGED PR, and transitionError toward done. The lead prompt (plugins/lifecycle/prompts/lead.md) says when to use the hatch: the PR is merged, or the user asks to end a stuck task. It must never be used to get past a failing gate on an open PR. The "Never work around a gate" rule stays. The hatch is the user's decision on a card, not the agent's.

### Guardrails

- Only the task lead may call it. Workers and helpers are refused, and no card is shown.
- An OPEN PR keeps today's rules. A done without an outcome is refused, and closed still needs gh pr close first unless gh cannot read the PR state.
- The state re-read after the card (the existing "task changed while this call was running" check) also covers the hatch.

### Out of scope, possible follow-ups (not filed)

- A user-only slash command or stage-dock menu entry ("End task...") that runs the hatch with no model turn. pi extensions can register commands, and pi-gui has extension command buttons. This is for when the lead itself is the blocker.
- Rescuing the ragetetris task above. Do it after this ships, or use the manual workaround now.

Related tasks: TASK-89 (archived: Done means the task's commits are on the base branch), TASK-87.4 (push guard, never push to a merged PR), TASK-167 (archived: set_stage close re-reads state after the card), TASK-290 (same class of bug: an epic subtask ending "completed" blocked its dependents).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A Spec task in review whose PR is MERGED: the lead calls set_stage done without an outcome, the user sees a confirm card that lists the stage, the skipped gates and their current failures, and on confirm the stage is done, the title is [Merged], the sidebar badge is purple and the backlog task is Done
- [ ] #2 The merged shortcut works the same from discuss, design, build, pr and monitor (unit test per stage)
- [ ] #3 Declining the card, closing it or typing a reply leaves the stage and state.json unchanged
- [ ] #4 With an OPEN PR, set_stage done without an outcome from review is still refused exactly as today (no bypass)
- [ ] #5 set_stage done with force, outcome completed or closed, and a reason shows a confirm card with the gate results, and ends the task with that outcome only after the user confirms, including when gh cannot read the PR state
- [ ] #6 A forced end never records merged unless gh reports the PR as MERGED
- [ ] #7 A worker or helper thread calling set_stage with force is refused and no card is shown
- [ ] #8 After a rescued end: TASK_DONE_EVENT fires once, the workers stop, the archive card is offered, an epic workflow counts it by its ending, and state.json records the from-stage and the skipped gates
- [ ] #9 The summary or archive card shows that the task ended with the rescue hatch, from which stage, and which gates were skipped
- [ ] #10 The refusals that dead-end today (monitor or pushedState with a merged PR, closable with a MERGED PR, transitionError toward done) name the rescue hatch, and tests assert the text
- [ ] #11 prompts/lead.md documents when to use the hatch and that it is never used to get past a failing gate on an open PR, and the prompt tests are updated
- [ ] #12 Verified on the real Electron surface: a scratch repo task whose PR is merged while in review is ended with the hatch and shows [Merged]
<!-- AC:END -->
