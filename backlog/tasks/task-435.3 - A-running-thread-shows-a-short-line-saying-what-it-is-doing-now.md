---
id: TASK-435.3
title: A running thread shows a short line saying what it is doing now
status: Done
assignee: []
created_date: '2026-12-17T10:02:28Z'
updated_date: '2026-12-30T06:47:24Z'
labels:
  - lifecycle
  - progress
dependencies: []
parent_task_id: TASK-435
priority: medium
type: feature
ordinal: 558000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Third slice of TASK-435. Facts say whether a task progresses but not what it is doing. Claude Code's agent view solves this with a hybrid line: text taken from the session's own recent output without a model, refreshed about every 15 seconds, plus a short summary by a small model at the end of each turn and every few minutes during a long turn (https://code.claude.com/docs/en/agent-view). A summary can sound busy while the agent loops, so the line is shown as what the agent says it is doing, separate from the facts-based progress.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A running thread shows a one-line description of its current activity that updates while it runs, without a model call
- [ ] #2 At the end of a turn, and every few minutes during a long turn, the line is replaced by a short model-written summary
- [ ] #3 The line is visibly distinct from the facts-based progress
- [ ] #4 A failed summary model call leaves the model-free line in place and does not affect the run
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: thread-activity-line
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #181: https://github.com/jkirsteins/pi-gui/pull/181
<!-- SECTION:FINAL_SUMMARY:END -->
