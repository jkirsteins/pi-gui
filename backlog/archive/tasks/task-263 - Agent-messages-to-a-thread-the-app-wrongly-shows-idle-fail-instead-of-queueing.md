---
id: TASK-263
title: Agent messages to a thread the app wrongly shows idle fail instead of queueing
status: To Do
assignee: []
created_date: '2026-12-09T10:18:45Z'
updated_date: '2026-12-13T17:20:42Z'
labels:
  - desktop
  - runtime
dependencies: []
priority: low
type: bug
ordinal: 272000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow-up from OpenSpec change `fix-reply-during-open-question` (design.md, decision D3).

That change makes the user's own composer send fall back to the queue when pi refuses a send with the new `SESSION_BUSY` error code (the app showed the thread idle while pi was still running its turn). Messages from other agents (`send_message_to_thread`) and scheduled runs still take the idle path when the app shows the target thread idle. If pi is in fact busy, they fail with "Session is already streaming".

The same change fixes the known cause of the wrong status: a workspace sync no longer resets thread statuses to idle. So this only matters if some other path leaves the app's status stale.

Why it was left out: agent and schedule sends to an idle thread go through `launchPromptDelivery` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`, which waits for a started run or a reply. A queued message produces neither, so it would report "prompt submission completed without starting a run". A fix needs `launchPromptDelivery` and the tool result to report "queued" in that case, and `deliverBackgroundInstruction` in `apps/desktop/electron/conversation/app-store-composer.ts` to queue on `isSessionBusyError`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 send_message_to_thread to a thread that pi is running, while the app shows it idle, queues the message and reports it as queued
- [ ] #2 A scheduled run's message to such a thread is queued, not refused
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:20:42Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-271, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
