---
id: TASK-423.8
title: >-
  Fix the compaction step wording in the task-state spec ("the first one" should
  be the latest Task state)
status: Done
assignee: []
created_date: '2026-12-16T13:13:32Z'
updated_date: '2026-12-30T07:51:27Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-423
priority: low
type: docs
ordinal: 527000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #168 (TASK-423.3, OpenSpec change stable-system-prompt-task-state), second review pass.

In the task-state spec (openspec/changes/stable-system-prompt-task-state/specs/task-state/spec.md around line 23, merged into openspec/specs/task-state/spec.md once the change is archived), the scenario "Unchanged Task state sends nothing, and a conversation without it gets it again" says that after compaction the new message equals "the first one". After review fix round 1 the scenario first runs discuss -> design -> design, so "the first one" now means the discuss message. The requirement and the check (plugins/lifecycle/test/lifecycle-task-state-message.test.ts) correctly expect the message to equal the latest (design) Task state. Only the wording is wrong; the behaviour and the check are right.

Related tasks: TASK-423.3, TASK-423
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The task-state spec's compaction step says the re-sent message equals the latest Task state, matching its check
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: fix-task-state-compaction-wording
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #317: https://github.com/jkirsteins/pi-gui/pull/317
<!-- SECTION:FINAL_SUMMARY:END -->
