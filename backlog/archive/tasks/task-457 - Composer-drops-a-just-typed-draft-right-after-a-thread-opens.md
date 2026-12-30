---
id: TASK-457
title: Composer drops a just-typed draft right after a thread opens
status: To Do
assignee: []
created_date: '2026-12-23T09:00:36Z'
updated_date: '2026-12-26T03:47:32Z'
labels:
  - bug
  - desktop
dependencies: []
parent_task_id: TASK-473
priority: medium
type: bug
ordinal: 605000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #212 (TASK-395). In isolated Electron, after the parent thread's transcript was visible, one `fill` into the composer fired an input event with the full draft. Then the visible composer and main's draft were both empty, before any sidebar action, in 5 of 9 runs. Logs: /tmp/pi-pr212-review.Inxuh3/review-ui-input.log. The ui-state-persistence quit test ("drafts, settings and child changes survive a quit right after the change") now wraps fill plus the draft check in expect().toPass(), which hides this. Find the cause (a draft reset when the thread finishes loading?), fix it, and remove the retry from the test.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A draft typed right after a thread opens is never cleared without a user action, proven by an e2e test without retries
- [ ] #2 The toPass retry in ui-state-persistence.spec.ts is removed
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-26T03:47:32Z

---

Duplicate of TASK-473.8: merged into it in the 2026-12-26 reshape of TASK-473 (desktop and phone share one client core).

---
<!-- COMMENTS:END -->
