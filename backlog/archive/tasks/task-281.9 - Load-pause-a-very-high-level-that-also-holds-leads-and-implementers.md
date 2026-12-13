---
id: TASK-281.9
title: 'Load pause: a very-high level that also holds leads and implementers'
status: To Do
assignee: []
created_date: '2026-12-10T22:41:30Z'
updated_date: '2026-12-13T17:25:50Z'
labels:
  - scheduling
  - performance
  - threads
dependencies: []
references:
  - TASK-187
parent_task_id: TASK-281
priority: low
type: enhancement
ordinal: 335000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Split from TASK-187 (OpenSpec change `turn-slots-and-load-pause`) on 2026-12-10 to keep that change to its acceptance criteria.

TASK-187 ships a load pause (off by default) that, above "Pause above" load per core (default 2.0), holds the next turn of lower-priority threads only: reviewers, PR babysitters and scheduled runs. Leads and implementers are never held by load; the turn cap (default 5) is their only brake.

Idea (from TASK-187's designer): a second "very high" level, for example fixed at 1.5 x "Pause above" (3.0 per core, 30 on a 10-core Mac), where every agent turn start is held, leads and implementers included. Threads the user starts and "Resume anyway" still always start. Running turns are never cut off.

Why: at the observed bad case (load about 550 on 10 cores), most load came from implementers running heavy tests, so holding only reviewers would not have reduced it much.

Do this only if overload still happens with the turn cap and the TASK-187 pause in use. Decide: fixed factor vs. its own Setting.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Above a very-high load level, no agent thread (leads and implementers included) starts a new turn, and each shows the paused-for-load state
- [ ] #2 User-sent messages and Resume anyway still start at once
- [ ] #3 The level and its resume behaviour are covered by a test with an injected load signal
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:25:50Z

---

Closed in the 2026-12-13 backlog trim: speculative or nice-to-have with no current demand. Restore it when it becomes a priority.

---
<!-- COMMENTS:END -->
