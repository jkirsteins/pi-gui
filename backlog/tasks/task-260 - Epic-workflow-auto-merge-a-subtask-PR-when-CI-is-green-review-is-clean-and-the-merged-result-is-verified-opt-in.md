---
id: TASK-260
title: >-
  Epic workflow: auto-merge a subtask PR when CI is green, review is clean and
  the merged result is verified (opt-in)
status: To Do
assignee: []
created_date: '2026-12-09T09:27:10Z'
labels:
  - lifecycle
  - orchestration
dependencies:
  - TASK-219
  - TASK-143
  - TASK-237
priority: medium
type: feature
ordinal: 269000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: split out of TASK-219 (epic workflow) on 2026-12-09, when the user chose the "Core" scope for its first version. In that version every subtask PR still needs the user's merge card. For an epic like TASK-204 that is about 10 merge cards.

Idea ("level 2" from the discussion): an opt-in, per-workflow setting, off by default. When the user approved the epic plan and the subtask specs, a subtask PR merges by itself once CI is green, the review has no open blocking finding, and the merge queue verified the merged result. This follows GitHub auto-merge, merge queues and Renovate-style automerge: the human approves intent once, and the merge happens later when its conditions hold.

Guardrails from the discussion: every auto-merge shows as "auto-merged by policy" on the board and in the task thread; a kill switch on the workflow thread returns to per-merge approval at once; a failed post-merge check pauses auto-merge for the whole workflow. The lifecycle rule "only the user approves a merge" needs an explicit exception: the stored opt-in counts as the user's advance approval, and agents must not be able to turn it on (hence TASK-237).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With the setting off (default), every subtask PR still needs the user's merge card
- [ ] #2 With the setting on, a subtask PR whose CI is green, whose review has no open blocking finding and whose merged result the merge queue verified merges with no user action, and the board marks it auto-merged by policy
- [ ] #3 An agent cannot turn the setting on; only the user can
- [ ] #4 A failed post-merge check turns auto-merge off for the whole workflow
<!-- AC:END -->
