---
id: TASK-473.9
title: >-
  Scroll anchoring: your send goes to the bottom, a jump-to-latest button, no
  fight with your drag (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-27T13:13:23Z'
labels:
  - desktop
  - transcript
dependencies:
  - TASK-473.17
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
- [ ] #1 Scrolled up, sending a message brings the user's row into view, on desktop and phone
- [ ] #2 A jump-to-latest button shows whenever the view is not at the bottom
- [ ] #3 A size change at the start of a drag does not scroll the view to the bottom
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-26 reshape: absorbs TASK-348 (jump-to-latest whenever not at the bottom) and TASK-360.47 (phone bottom pin vs drag). Covers the desktop and the phone with the same code in the shared client core (TASK-473.17), as the user decided on 2026-12-26. No subtask merges with only one surface done.

OpenSpec change: scroll-anchoring
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #274: https://github.com/jkirsteins/pi-gui/pull/274
<!-- SECTION:FINAL_SUMMARY:END -->
