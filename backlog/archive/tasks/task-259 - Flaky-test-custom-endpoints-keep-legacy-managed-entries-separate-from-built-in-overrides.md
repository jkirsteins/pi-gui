---
id: TASK-259
title: >-
  Flaky test: custom endpoints keep legacy managed entries separate from
  built-in overrides
status: To Do
assignee: []
created_date: '2026-12-09T09:17:08Z'
updated_date: '2026-12-13T17:43:31Z'
labels:
  - desktop
  - tests
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/49
priority: medium
type: bug
ordinal: 268000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-147 implementer (PR #49). The core test "custom-endpoints: keep legacy managed entries separate from built-in overrides" fails about 1 in 10-20 runs with 1 worker on the TASK-147 branch, also before its last fix round (396681b2); not seen failing on jk. Likely cause: TASK-147's background startup scan refresh runs during setCustomProvider and clears its lastError when no thread is selected. Keeping lastError in that refresh did not fix it (still 1/20), so the cause is not confirmed. Flaky tests in the core suite can fail the lifecycle's PR gate for unrelated tasks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The cause of the intermittent failure is found and fixed in the product or the test, with no sleep or longer timeout
- [ ] #2 The test passes 50 runs in a row with 1 worker and with 4 workers
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:43:31Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
