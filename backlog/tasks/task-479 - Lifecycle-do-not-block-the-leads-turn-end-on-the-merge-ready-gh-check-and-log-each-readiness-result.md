---
id: TASK-479
title: >-
  Lifecycle: do not block the lead's turn end on the merge-ready gh check, and
  log each readiness result
status: To Do
assignee: []
created_date: '2026-12-24T23:32:30Z'
labels:
  - lifecycle
  - monitor
dependencies: []
priority: medium
type: bug
ordinal: 657000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Left open from TASK-201 (merged in PR #250, change refresh-merge-state-on-babysitter-turn, which made the PR Babysitter's turn end refresh the idle lead's CI/Ready state via /lifecycle-merge-check).

1. The lead's monitor `agent_settled` handler in plugins/lifecycle/extensions/lifecycle.ts awaits `gh pr view` (30s timeout) through settleMonitor/refreshMergeReady. pi awaits agent_settled handlers before the session goes idle, so a monitor lead shows as running for as long as gh takes. Move the check off the settle path (fire and forget, rename when it resolves) or shorten the timeout. Also drop the `"agent_settled" as never` cast. (Former TASK-120.)
2. refreshMergeReady logs neither gh's exit code nor its output, so a missed merge card (TASK-201 evidence, ragetetris PR #4, 2026-12-13) cannot be diagnosed. Log each readiness result: exit code, state, mergeable, mergeStateStatus, pending/failed checks.

Related tasks: TASK-201
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A monitor-stage lead turn goes idle without waiting for gh pr view to return
- [ ] #2 Each readiness check logs its gh exit code and the PR's state, mergeable, mergeStateStatus and check summary
- [ ] #3 Every scenario in the OpenSpec change has a runnable check
<!-- AC:END -->
