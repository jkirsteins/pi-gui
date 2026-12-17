---
id: TASK-435.1
title: >-
  A lifecycle task shows facts-based progress: time in stage, scenarios passing,
  last commit, gate tries, quiet time
status: Done
assignee: []
created_date: '2026-12-17T10:00:14Z'
updated_date: '2026-12-17T11:20:09Z'
labels:
  - lifecycle
  - progress
dependencies:
  - TASK-431.1
parent_task_id: TASK-435
priority: high
type: feature
ordinal: 556000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
First slice of TASK-435. Today a task in Build shows only its stage. The most trustworthy progress signal is facts the lifecycle and git already hold: how long the task has been in its stage, how many scenario checks pass on the current code and when that was last known, when the last commit was, how many gate attempts there were. The lifecycle does not record when a stage was entered or when a check ran, and only gates record check runs (TASK-431.1 makes worker runs count). A long quiet period is legitimate (a single check may take 30 minutes), so quiet time is shown as a plain fact, never as a verdict. One narrow loop signal is allowed because it rests on the lifecycle's own ground truth: the same scenario check failed several times on different code with no new pass. Decided by the user: no general loop heuristics, no automatic actions, never run checks only to measure progress.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A task's status shows how long it has been in its current stage
- [ ] #2 A task in build or later shows scenarios passing out of total on the current code, and how long ago that was known
- [ ] #3 A task shows the time since its last commit and the number of gate attempts in the current stage
- [ ] #4 Showing progress never runs a scenario check
- [ ] #5 When the same scenario check failed on several different code versions with no new pass, the task shows that as information naming the check
- [ ] #6 No progress signal stops, pauses or messages a run
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: task-progress-facts. Decided 2026-12-17: build on the check ledger as it is (gate runs only until TASK-431.1 lands); add timestamps to ledger runs; show 'not known yet' before the first recorded run and the age of the result. Worker run recording stays in TASK-431.1.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #179: https://github.com/jkirsteins/pi-gui/pull/179
<!-- SECTION:FINAL_SUMMARY:END -->
