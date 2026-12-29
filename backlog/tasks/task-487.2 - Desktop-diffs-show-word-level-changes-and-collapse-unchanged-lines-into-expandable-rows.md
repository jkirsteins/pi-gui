---
id: TASK-487.2
title: >-
  Desktop diffs show word-level changes and collapse unchanged lines into
  expandable rows
status: To Do
assignee: []
created_date: '2026-12-28T20:33:00Z'
labels: []
dependencies: []
parent_task_id: TASK-487
priority: high
type: feature
ordinal: 741000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The desktop timeline (an edit or write step expanded) and the Changes panel render diffs with whole-line colors, so small edits are hard to read; the timeline also shows raw @@ headers and all context lines. TASK-305.13 already does word-level changes in the approval card and may be reused. Decisions are in the parent TASK-487 (word-level highlights, at most 2 unchanged lines around a change, longer stretches as expandable 'N unmodified lines' rows, no raw @@ headers, phone matches desktop).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In a changed line pair, the changed words are marked in a stronger shade than the rest of the line
- [ ] #2 The timeline and the Changes panel show at most 2 unchanged lines around each change
- [ ] #3 Each longer unchanged stretch is one 'N unmodified lines' row, and clicking it shows the hidden lines
- [ ] #4 No raw @@ hunk header is shown in the timeline or the Changes panel
<!-- AC:END -->
