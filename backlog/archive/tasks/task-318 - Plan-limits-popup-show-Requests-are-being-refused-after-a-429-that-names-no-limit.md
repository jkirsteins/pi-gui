---
id: TASK-318
title: >-
  Plan limits popup: show "Requests are being refused" after a 429 that names no
  limit
status: To Do
assignee: []
created_date: '2026-12-11T07:26:11Z'
updated_date: '2026-12-13T17:25:30Z'
labels:
  - usage
  - context-meter
dependencies: []
references:
  - openspec/changes/plan-limit-accuracy/design.md
  - packages/pi-sdk-driver/src/session-usage.ts
  - apps/desktop/src/features/conversation/context-meter.tsx
priority: low
type: enhancement
ordinal: 340000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow-up from the OpenSpec change plan-limit-accuracy (backlog TASK-118).

That change shows "Limit reached" in the context-meter popup when a response carries `anthropic-ratelimit-unified-status: rejected` together with a representative claim. A 429 that carries no unified headers, or only `-status: rejected` without a claim, gives no reading: the popup keeps its last reading. A spike (design.md of plan-limit-accuracy, Spike 4) showed Claude Code calls such a 429 "Server is temporarily limiting requests (not your usage limit)", so naming a window would be false.

On 2026-12-10 the user hit 429 rate_limit_error ("This request would exceed your account's rate limit") on the native anthropic provider while the popup still said 99% weekly with time to spare. The response headers were not stored, so it is unknown which kind of 429 it was.

Idea: after any 429 (or any refused request), show a separate line in the Plan limits section such as "Requests are being refused" with when it was last seen, without claiming a specific limit is reached. Needs new card text and a design decision on when the line clears (for example the next 2xx response). Optionally store the headers of the last non-2xx response so such cases can be diagnosed.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:25:30Z

---

Closed in the 2026-12-13 backlog trim: speculative or nice-to-have with no current demand. Restore it when it becomes a priority.

---
<!-- COMMENTS:END -->
