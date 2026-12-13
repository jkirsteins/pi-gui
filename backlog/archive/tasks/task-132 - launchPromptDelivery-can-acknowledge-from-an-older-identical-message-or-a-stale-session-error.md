---
id: TASK-132
title: >-
  launchPromptDelivery can acknowledge from an older identical message or a
  stale session error
status: To Do
assignee: []
created_date: '2026-12-06T18:58:16Z'
updated_date: '2026-12-13T17:29:09Z'
labels:
  - orchestration
dependencies: []
priority: low
type: bug
ordinal: 132000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #22 (OpenSpec change send-message-returns-on-delivery).

In apps/desktop/electron/orchestration/app-store-orchestration.ts, launchPromptDelivery matches the last user message with the same text. It can still match an older identical message that already has a reply after it, if a session event for the recipient reaches the listener before the new optimistic message is appended. On the cross-project path that window is the await on ensureSessionReady. On the same-project path it exists only when the recipient's transcript is not loaded yet. The tool would then return "sent" (status responded) before the send has started, so a later start failure would go unreported.

The same window applies to a stale getSessionError left from the recipient's previous failed run. It would be reported as a start failure even though the send then clears it and runs. Both cases need an event for an idle recipient during that window, so they are unlikely. A fix could compare against a transcript snapshot taken before delivery, or ignore state from before the send.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The acknowledgement ignores transcript items and session errors that existed before the send started
- [ ] #2 A test covers a recipient with an earlier identical message and reply, and with a stale session error
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:29:09Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
