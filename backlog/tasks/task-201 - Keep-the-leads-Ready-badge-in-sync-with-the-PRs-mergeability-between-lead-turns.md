---
id: TASK-201
title: >-
  Keep the lead's Ready badge in sync with the PR's mergeability between lead
  turns
status: Done
assignee: []
created_date: '2026-12-07T09:03:11Z'
updated_date: '2026-12-24T23:32:54Z'
labels:
  - lifecycle
  - monitor
dependencies: []
references:
  - plugins/lifecycle/src/merge-ready.ts
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/prompts/babysitter.md
priority: high
type: bug
ordinal: 198000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Problem
In Monitor, the lead's "Ready" badge (session name, from `state.mergeReady`) is recomputed only in the lead's `agent_settled` handler (plugins/lifecycle/extensions/lifecycle.ts, `refreshMergeReady` in plugins/lifecycle/src/merge-ready.ts). Nothing refreshes it between lead turns. The PR Babysitter keeps the PR mergeable, but it wakes on a slowing interval (30 min once ready), so the badge can say Ready for up to ~30 minutes while the PR is CONFLICTING or a check fails.

## Evidence (2026-12-07, PR #31 "Workspace auto icon")
- 08:29 UTC babysitter run: MERGEABLE.
- 08:50 UTC PR #38 merged into jk -> PR #31 became CONFLICTING / DIRTY. Sidebar still showed "Ready".
- 08:59 UTC babysitter run merged jk, resolved conflicts, pushed, messaged the lead; only then did the lead's turn settle and the badge get rechecked.

## Possible shapes (not decided)
- The babysitter's report wakes the lead anyway; additionally refresh the badge when the babysitter reports any state change, including "became unmergeable".
- Or a host-side periodic `gh pr view` refresh for monitor-stage leads, independent of agent turns (watch TASK-120: do not block turn settle on gh).
- Or shorten the babysitter's ready interval cap.

Related: TASK-120 (gh check blocks settle), TASK-121 (stale mergeReady after leaving monitor), TASK-142 (merge card relies on the same readiness), TASK-143 (merge queue).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a monitor-stage PR stops being mergeable (conflict, failing or pending check, draft, closed), the lead's Ready badge goes away within a bounded time without the lead running a turn
- [ ] #2 When the PR becomes mergeable again, the badge returns within the same bound
- [ ] #3 The merge card is not offered while the badge would be stale
- [ ] #4 Every scenario in the OpenSpec change has a runnable check
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-120: Do not block lead turn settle on the merge-ready gh check
From the review of PR #18 (simplify-sidebar-thread-indicators). plugins/lifecycle/extensions/lifecycle.ts awaits `gh pr view` (30s timeout) in its agent_settled handler. pi awaits extension agent_settled handlers before publishing agent_settled, and pi-sdk-driver only marks the session idle on that event (packages/pi-sdk-driver/src/session-supervisor.ts). So a monitor-stage lead shows as running for as long as gh takes (about 1s, up to 30s on a hung network), and prompts sent meanwhile are deferred. Options: do not await the refresh (fire and forget, rename when it resolves), or use a much shorter timeout. Also drop the unneeded `"agent_settled" as never` cast; pi 1.8.0 types the event.

Acceptance criteria of TASK-120:
- [ ] #1 A lead turn in monitor goes idle without waiting for gh pr view to return
- [ ] #2 The agent_settled handler is registered without a type cast

### Evidence 2026-12-13: merge card never shown (ragetetris PR #4, task "Garbage name labels")
Running app: release build started 2026-12-11 20:22 (state still in `.pi/task/`); same agent_settled merge-ready logic as today's source.
- 17:02Z PR #5 merged into main -> PR #4 CONFLICTING. 18:26:56Z lead entered monitor while still conflicting.
- 18:27:05Z lead turn ended; readiness check ran and correctly saw not ready (turn-capture checkpoint closed 0.7 s after the final reply).
- 18:27:49Z babysitter merged main and pushed; Vercel status + check run green by 18:28:01Z. The lead's own `gh pr view 4` at 18:28:20Z returned CLEAN / MERGEABLE.
- 18:28:23Z the lead's next turn (triggered by the babysitter's report) ended. Its turn-capture checkpoint closed at 18:28:35Z: ~12 s of end-of-turn work before it (capture itself took 49 ms; normally under 1 s). The thread showed a spinner meanwhile. The check did NOT mark the PR ready: no `[Ready]` session_info entry, `mergeReady: false` in state.json, no merge card question entry at all.
- Nothing re-checked until the user typed "merge" at 18:32:07Z.
- Why that one check said not ready is unknown: the plugin logs neither the `gh` exit code nor its output. Likely `gh` was slow and GitHub returned UNKNOWN mergeability for the fresh merge commit, or `gh` failed.
- Contrast: ragetetris PR #5 at 17:01Z, same app, card shown ~1 s after the turn ended.
Takeaways for the fix: (1) a single check per lead turn is not enough even when the PR becomes ready right before the turn ends; retry while in monitor; (2) log each readiness result (exit code, state, mergeable, pending checks) so the next miss is diagnosable; (3) keep the check off the settle path (TASK-120 part).

Picked up as OpenSpec change refresh-merge-state-on-babysitter-turn (task "Fresh CI state"). Scope: AC #1-#3 (refresh on the PR Babysitter's turn end, lead title and merge card follow it). The TASK-120 part (do not block settle on gh) and per-result logging stay open.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #250: https://github.com/jkirsteins/pi-gui/pull/250
<!-- SECTION:FINAL_SUMMARY:END -->
