---
id: TASK-281.22
title: >-
  Flaky core test on jk: "new thread routes disabled-model recovery to settings
  models"
status: To Do
assignee: []
created_date: '2026-12-12T12:35:19Z'
updated_date: '2026-12-13T17:43:44Z'
labels:
  - desktop
  - testing
dependencies: []
references:
  - apps/desktop/tests/core/new-thread-composer.spec.ts
  - TASK-204.8
  - https://github.com/jkirsteins/pi-gui/pull/103
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 398000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found 2026-12-12 when it failed TASK-204.8's monitor gate (PR #103).

The test `new thread routes disabled-model recovery to settings models` in apps/desktop/tests/core/new-thread-composer.spec.ts is flaky. After the test changes the enabled models, the model badge still reads "openai:gpt-5" instead of "No models available" when its 5 s wait ends. Likely a race between the model setting change and the model list refresh.

Evidence from the TASK-204.8 implementer:
- plain jk (separate checkout): 2 of 8, then 7 of 20 runs failed;
- PR #103 head: 3 of 8, then 2 of 20 runs failed.
The failing path uses none of PR #103's code.

Fix direction: make the test wait for the model list refresh after changing the enabled models (no wall-clock waits), or fix the race in the app if the badge can really show a stale model.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test passes in at least 40 repeated runs on jk, including under machine load
- [ ] #2 The cause (test race or app race) is named in the task notes
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:43:44Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
