---
id: TASK-487.1
title: >-
  Desktop diffs show word-level changes and collapse unchanged lines into
  expandable rows
status: To Do
assignee: []
created_date: '2026-12-27T15:05:39Z'
updated_date: '2026-12-28T20:34:29Z'
labels: []
dependencies: []
parent_task_id: TASK-487
priority: high
type: feature
ordinal: 728000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The desktop timeline (an edit or write step expanded) and the Changes panel both render diffs with one component. Whole-line colors make small edits hard to read, and the timeline shows raw @@ headers and all context lines. Decisions are in the parent TASK-487.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In a changed line pair, the changed words are marked in a stronger shade than the rest of the line
- [ ] #2 The timeline and the Changes panel show at most 2 unchanged lines around each change
- [ ] #3 Each longer unchanged stretch is one 'N unmodified lines' row, and clicking it shows the hidden lines
- [ ] #4 No raw @@ hunk header is shown in the timeline or the Changes panel
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-28T20:34:29Z

---

Duplicate of TASK-487.2 (created twice when the backlog server timed out).

---
<!-- COMMENTS:END -->
