---
id: TASK-473.9
title: 'Desktop: your own send scrolls the transcript to the bottom'
status: To Do
assignee: []
created_date: '2026-12-24T10:07:49Z'
labels:
  - desktop
  - transcript
dependencies: []
parent_task_id: TASK-473
priority: medium
type: bug
ordinal: 646000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: any upward wheel movement switches the viewport to "reading" (use-timeline-viewport.ts), and only the jump button calls jumpToLatest (conversation-timeline.tsx). A send while slightly scrolled up puts your message below the visible area with only "New activity below". Slack, ChatGPT and Claude bring the user to their own message.
Scope: a user send (send, queue, steer) calls jumpToLatest. The always-visible jump button is TASK-348, which moves under this epic.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Scrolled up, sending a message brings the user's row into view
<!-- AC:END -->
