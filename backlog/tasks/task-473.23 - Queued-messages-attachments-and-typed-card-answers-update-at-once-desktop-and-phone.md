---
id: TASK-473.23
title: >-
  Queued messages, attachments and typed card answers update at once (desktop
  and phone)
status: To Do
assignee: []
created_date: '2026-12-26T03:55:58Z'
updated_date: '2026-12-26T03:58:08Z'
labels:
  - desktop
  - ios
  - ux
  - composer
dependencies:
  - TASK-473.17
  - TASK-473.7
parent_task_id: TASK-473
priority: medium
type: bug
ordinal: 676000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why (2026-12-26 follow-up audit, helper thread 750ae547):
- Delete, Steer and Edit of a queued message, and adding or removing an attachment, show nothing until main stores the change; Edit fills the composer only after main answers (use-session-composer.tsx:396-490).
- A question card answered with typed text stays on "Answering..." until the text is delivered into the turn, including session start when idle (app-store-composer.ts:1162-1178).
Scope: optimistic overlays in the shared client core for the queue list and attachment chips; a typed card answer hides the card at once and shows as a sending message (builds on TASK-473.7), restored on failure.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With removeQueuedComposerMessage held, the queued row is gone within 150 ms, on desktop and phone
- [ ] #2 With delivery held, a typed card answer hides the card and shows a sending message within 150 ms
- [ ] #3 A failure restores the previous state with a visible error
<!-- AC:END -->
