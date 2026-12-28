---
id: TASK-487.3
title: 'Phone transcript: tap an edit step to see its diff, rendered like the desktop'
status: To Do
assignee: []
created_date: '2026-12-28T20:33:12Z'
labels: []
dependencies:
  - TASK-487.2
parent_task_id: TASK-487
priority: high
type: feature
ordinal: 742000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On the phone an edit or write step is a one-line row; the transcript protocol from the desktop does not carry the diff. Needs the desktop slice's rendering rules. Decisions are in the parent TASK-487 (word-level highlights, at most 2 unchanged lines around a change, longer stretches as expandable 'N unmodified lines' rows, no raw @@ headers, phone matches desktop).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The desktop sends the diff of an edit or write step to the phone
- [ ] #2 Tapping an edit step on the phone shows its diff with word-level highlights and collapsed unchanged lines
- [ ] #3 Tapping an 'N unmodified lines' row on the phone shows the hidden lines
<!-- AC:END -->
