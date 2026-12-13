---
id: TASK-201
title: >-
  Keep the lead's Ready badge in sync with the PR's mergeability between lead
  turns
status: To Do
assignee: []
created_date: '2026-12-07T09:03:11Z'
updated_date: '2026-12-13T17:18:41Z'
labels:
  - lifecycle
  - monitor
dependencies: []
references:
  - plugins/lifecycle/src/merge-ready.ts
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/prompts/babysitter.md
priority: medium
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
<!-- SECTION:NOTES:END -->
