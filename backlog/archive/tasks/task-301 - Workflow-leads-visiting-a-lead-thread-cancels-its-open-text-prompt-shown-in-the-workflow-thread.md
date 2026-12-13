---
id: TASK-301
title: >-
  Workflow leads: visiting a lead thread cancels its open text prompt shown in
  the workflow thread
status: To Do
assignee: []
created_date: '2026-12-10T10:56:28Z'
updated_date: '2026-12-13T17:35:21Z'
labels:
  - epic-workflow
dependencies: []
priority: low
type: bug
ordinal: 315000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while building the change workflow-thread-single-entry-point (PR #76). A workflow lead's cards are now drawn in the workflow thread. But when the user opens a lead thread, pi-gui cancels that lead's open non-question modal prompts (for example a text input). If the user visits a lead before answering its text prompt in the workflow thread, the prompt is cancelled. Confirm and pick cards are not affected. Fix: do not cancel a workflow lead's prompts when its thread is left, because the prompt lives in the workflow thread.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Opening and leaving a workflow lead thread leaves that lead's open text prompt open and answerable in the workflow thread
- [ ] #2 Prompts of threads outside a workflow behave as before
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:35:21Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
