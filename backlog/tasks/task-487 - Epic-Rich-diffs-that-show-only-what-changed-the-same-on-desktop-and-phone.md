---
id: TASK-487
title: 'Epic: Rich diffs that show only what changed, the same on desktop and phone'
status: To Do
assignee: []
created_date: '2026-12-26T03:32:13Z'
updated_date: '2026-12-28T20:36:17Z'
labels: []
dependencies: []
priority: high
type: feature
ordinal: 670000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Diffs today color whole lines, so a one-word edit in a long line is hard to spot, and timeline diffs carry raw @@ hunk headers and every context line the tool sent. The phone shows no diffs at all: an edit is a one-line row. The user wants richer, focused diffs and desktop/phone parity.

Decisions from the user (thread 'Make diff rendering better', 2026-12-26): (1) a changed line shows word-level highlights: removed and added lines keep their red and green, and the exact words or characters that changed get a stronger shade, like GitHub. No side-by-side mode. (2) 'Show only what changes': show changed lines with at most 1 or 2 unchanged lines around them; every longer unchanged stretch becomes an 'N unmodified lines' row that expands on click or tap; no raw @@ hunk headers anywhere. (3) The phone (iOS companion app) gets every desktop diff view, so desktop and phone show diffs the same way.

Slices: desktop rendering first (it fixes the rules both surfaces follow), then phone transcript diffs, the phone 'Edited N files' card, and a phone Changes screen.

Related tasks: TASK-305.13 (word-level changes in the approval card change view, possible code to reuse), TASK-360 (iOS companion app epic), TASK-360.33 (iOS transcript and cards look like the desktop).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every subtask is Done
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Filed from thread 'Make diff rendering better' on 2026-12-28. The user chose to keep this in the backlog only and not start work yet. Slices in order: TASK-487.2 (desktop) -> TASK-487.3 (phone transcript diffs) -> TASK-487.4 (phone Edited N files card) -> TASK-487.5 (phone Changes screen). Closed as duplicates: TASK-487.1.

Lifecycle task "Rich diffs backlog" was dropped: The user chose to keep the diff work in the backlog only and not start it yet.
<!-- SECTION:NOTES:END -->
