---
id: TASK-473.7
title: >-
  Desktop: your message shows in the transcript at once as sending, or failed
  with Retry and Edit
status: To Do
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-24T10:08:49Z'
labels:
  - desktop
  - ux
dependencies:
  - TASK-473.12
parent_task_id: TASK-473
priority: high
type: feature
ordinal: 644000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's symptom "the message disappears and appears later with no indication". The renderer draws no row of its own; main adds the user row only after ensureSessionReady, waitForStartingPrompt, reload settling and persistSnapshot (app-store-composer.ts, session-supervisor.ts), which can take seconds. The only feedback is "Sending..." on the button. composer-send and action-feedback specs currently require the row only after main's handler is released; this slice changes that contract.
Scope: on Enter the renderer adds an optimistic user row keyed by the client id, marked sending; main's row replaces it in place; on failure the row shows Failed with Retry and Edit (the text also goes back to the composer as today). Queued and steered messages get the same treatment. Depends on the client message id slice.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With main's send handler held, the message shows in the transcript marked sending within 150 ms of Enter
- [ ] #2 When main's copy arrives it replaces the optimistic row with no duplicate
- [ ] #3 A failed send leaves a Failed row with Retry and Edit
<!-- AC:END -->
