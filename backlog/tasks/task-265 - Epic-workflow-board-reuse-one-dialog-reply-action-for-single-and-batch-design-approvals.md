---
id: TASK-265
title: >-
  Epic workflow board: reuse one dialog-reply action for single and batch design
  approvals
status: To Do
assignee: []
created_date: '2026-12-09T10:28:20Z'
labels:
  - desktop
  - renderer
  - orchestration
dependencies:
  - TASK-219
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
