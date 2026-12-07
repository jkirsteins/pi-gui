---
id: TASK-204.6
title: 'Responsive UI: migrate composer actions to the shared action helper'
status: To Do
assignee: []
created_date: '2026-12-07T11:15:29Z'
labels:
  - desktop
  - renderer
  - ux
dependencies:
  - TASK-204.2
references:
  - apps/desktop/src/features/conversation/hooks/use-session-composer.tsx
parent_task_id: TASK-204
priority: high
type: enhancement
ordinal: 207000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Subtask of TASK-204. Depends on TASK-204.2 (shared action helper, slow-main test hook).

Move the 11 updateSnapshot call sites in apps/desktop/src/features/conversation/hooks/use-session-composer.tsx (send, stop, queue, attachments, model and similar) to the shared action helper: pending state after a short delay, de-dup, inline errors. Send must keep the draft on failure (today updateSnapshot rethrows so drafts are not cleared). Streaming, stop and queued messages must keep working.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every composer action that calls main uses the shared helper
- [ ] #2 With main slowed by the test hook, send and stop show a pending state, a double click runs once, and a failed send keeps the draft and shows the error inline
- [ ] #3 Existing composer core e2e specs still pass
<!-- AC:END -->
