---
id: TASK-473.7
title: >-
  Your message shows at once as sending; a failed send keeps the text with Retry
  and Edit; drafts per thread (desktop and phone)
status: To Do
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-26T03:34:53Z'
labels:
  - desktop
  - ux
dependencies:
  - TASK-473.17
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
- [ ] #1 With the host's send held, the message shows in the transcript marked sending within 150 ms, on desktop and phone
- [ ] #2 When the confirmed copy arrives it replaces the optimistic item with no duplicate
- [ ] #3 A refused, failed or unconfirmed send leaves a Failed item with Retry and Edit and the text is not lost
- [ ] #4 A draft typed in one thread does not show in another
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-26 reshape: absorbs TASK-473.4 (phone optimistic bubble, per-thread drafts, text kept on failure). Covers the desktop and the phone with the same code in the shared client core (TASK-473.17), as the user decided on 2026-12-26. No subtask merges with only one surface done. TASK-473.4's audit notes still apply: ComposerBar clears text whatever the outcome, iPhone ThreadScreen lacks .id(thread.id), the core adds no local item.
<!-- SECTION:NOTES:END -->
