---
id: TASK-305.3
title: >-
  Implementer proves each scenario test fails when the behaviour is broken,
  before review
status: To Do
assignee: []
created_date: '2026-12-10T13:05:35Z'
updated_date: '2026-12-29T21:24:02Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-305
priority: medium
type: enhancement
ordinal: 323000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
In "Recap on merge and archive cards" (PR #73), 4 of 12 BLOCKING findings were tests that still passed with the behaviour broken: a fake that returned the same JSON for every call, a check that imported the constant under test, checks that never observed `gh` calls, and a wrong-stage case masked by another guard. The implementer only showed each test failing before the code existed. The reviewer found them by breaking the code on purpose (mutation). That costs a whole review round each time.

## Direction
- implementer.md: for each scenario test, after the code passes, break the behaviour once in a throwaway change (remove the guard, return a wrong value, skip the call) and confirm the test fails, then restore. Report the mutation and the failing assertion per scenario in the report and the PR description.
- Keep it cheap: one mutation per scenario, chosen by the implementer; no mutation framework.
- reviewer.md keeps its own mutation checks.

Related: TASK-105 (reviewer.md blocking criteria for weak checks).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 implementer.md tells the implementer to break each scenario's behaviour once and confirm its test fails before reporting
- [ ] #2 The implementer's report and PR description list the mutation and the failing assertion per scenario
- [ ] #3 No mutation is left in a commit
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-13T18:32:03Z

---

2026-12-13: the line "reviewer.md keeps its own mutation checks" is replaced by TASK-305.15. A reviewer mutation blocks only when it shows a check missing a failure the approved review bar covers. Otherwise it is a NOTE.

---

created: 2026-12-29T21:24:02Z

---

Dropped 2026-12-29 in discuss, before any design. User's words: "Not convinced this adds value in tune with the codebase complexity increase". They then chose "Drop it and archive TASK-305.3". Findings: in the review logs kept locally since 2026-12-15, about 11 of 40 blocking findings were weak tests (approximate text count), but in only about 3 of 11 reviews with blockers were they the only blockers, so few fix rounds would be saved. The step would add at least one test run per scenario to every task. The reviewer still finds weak tests inside the review bar.

---
<!-- COMMENTS:END -->
