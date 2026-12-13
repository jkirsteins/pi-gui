---
id: TASK-305
title: >-
  Epic: shorter task lifecycle - right design first, fewer review rounds,
  cheaper approvals
status: To Do
assignee: []
created_date: '2026-12-10T13:05:04Z'
updated_date: '2026-12-13T18:32:01Z'
labels:
  - lifecycle
dependencies: []
priority: high
type: feature
ordinal: 320000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
Tasks under the lifecycle plugin spend most of their time in review loops and waiting on approval cards, not in useful work. Evidence from the task "Recap on merge and archive cards" (PR #73, 2026-12-10):
- 5.5 hours elapsed for a small feature. About 4 hours were approval cards waiting for the user; agent work was about 1.5 hours.
- 3 review passes with 12 BLOCKING findings, all real. 6 were code bugs, and 4 of those were races that existed only because the design had the plugin call `gh` for data the app already tracked (task pull request records) and could already send (pi event bus). 4 were tests that passed with the behaviour broken. 2 were contradictions in the lead's prompt.
- Each fix round patched the previous round's code. Nothing stepped back until the user did, after the cap of 2 rounds.
- Every contract change in review went back through design -> build -> pr -> review, with the full approval card each time. A one-line scenario fix needed the same trip.

## Goal
Keep quality (all findings stay blocking, the user still approves every contract change) while cutting rounds and waiting:
- the design reuses what the repository already has, so fewer bugs reach review;
- review stops patching and offers a simpler design when the signs show the design is wrong;
- tests are proven able to fail before review;
- contract changes in review show only the delta and do not repeat build and pr;
- task-local files stay out of git.

The lifecycle plugin runs in many repositories. Every subtask must stay generic and must not depend on pi-gui or its CI.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every subtask is merged or explicitly dropped
- [ ] #2 A re-run of a task like Recap on merge and archive cards shows fewer review rounds and less user waiting than PR #73
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-13T18:32:01Z

---

2026-12-13: the goal line "all findings stay blocking" is replaced by TASK-305.15. Findings block only against a review bar the user approves at design time. Everything else becomes a NOTE and a backlog task.

---
<!-- COMMENTS:END -->
