---
id: TASK-120
title: Do not block lead turn settle on the merge-ready gh check
status: To Do
assignee: []
created_date: '2026-12-06T18:40:54Z'
updated_date: '2026-12-13T17:18:44Z'
labels: []
dependencies: []
references:
  - >-
    backlog/tasks/task-345 -
    Thread-keeps-showing-Working...-after-the-models-final-reply-although-the-turn-is-over.md
priority: medium
type: bug
ordinal: 120000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #18 (simplify-sidebar-thread-indicators). plugins/lifecycle/extensions/lifecycle.ts awaits `gh pr view` (30s timeout) in its agent_settled handler. pi awaits extension agent_settled handlers before publishing agent_settled, and pi-sdk-driver only marks the session idle on that event (packages/pi-sdk-driver/src/session-supervisor.ts). So a monitor-stage lead shows as running for as long as gh takes (about 1s, up to 30s on a hung network), and prompts sent meanwhile are deferred. Options: do not await the refresh (fire and forget, rename when it resolves), or use a much shorter timeout. Also drop the unneeded `"agent_settled" as never` cast; pi 1.8.0 types the event.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A lead turn in monitor goes idle without waiting for gh pr view to return
- [ ] #2 The agent_settled handler is registered without a type cast
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: TASK-345 (High) is the general symptom: a thread keeps showing Working after its final reply. It was seen in a lead in discuss, where this gh check does not run, so another step is involved. Fix both with the same approach if TASK-345 finds the settle path is the cause.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:18:44Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-201, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
