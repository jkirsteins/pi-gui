---
id: TASK-265
title: >-
  Epic workflow board: reuse one dialog-reply action for single and batch design
  approvals
status: To Do
assignee: []
created_date: '2026-12-09T10:28:20Z'
updated_date: '2026-12-13T17:34:50Z'
labels:
  - desktop
  - renderer
  - orchestration
dependencies:
  - TASK-219
references:
  - >-
    backlog/tasks/task-244.3 -
    Move-the-workflow-board-out-of-the-transcript-into-a-Workflow-tab-in-the-right-side-panel.md
priority: low
type: chore
ordinal: 274000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #59 (TASK-219, epic workflow). apps/desktop/src/features/workflows/workflow-board.tsx (around line 140) adds its own renderer-to-IPC call to answer several "Approve design" cards at once, separate from the path that answers an ordinary question card. Use one target-aware dialog reply action for both, and keep the focus behaviour local to the ordinary question card.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The batch approval and the ordinary question card answer dialogs through the same renderer action
- [ ] #2 Existing question-card and batch-approval tests still pass
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: TASK-244.3 (High) moves the workflow board into a Workflow tab in the right side panel. The approval actions move with it; do this cleanup together with or after that move to avoid conflicts in workflow-board.tsx.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:34:50Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
