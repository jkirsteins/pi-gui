---
id: TASK-305.4
title: >-
  Review tripwire: offer the user "simplify or patch" when findings show the
  design is wrong
status: To Do
assignee: []
created_date: '2026-12-10T13:05:35Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-305
priority: high
type: enhancement
ordinal: 324000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
designer.md already says "first look for a simpler design that removes the problem", but the designer applies it one finding at a time. In "Recap on merge and archive cards" (PR #73): review 1 had 9 BLOCKING findings; review 2's 2 findings were all in code that fix round 1 added; review 3's finding was in code fix round 2 added. Nothing stepped back until the user, angry, asked to simplify after the round cap. The simplified design then removed the code behind most findings.

## Direction
A tripwire stops patching and puts a choice to the user:
- the first review has 5 or more BLOCKING findings, or
- a fix round's findings are in lines the previous fix round added (the reviewer can say so per finding, or the lead compares against the previous round's commits).

When it fires, the designer writes a "simplify" option next to the patch plan: what a simpler design removes, what it costs. The lead asks the user "simplify or patch" with an ask_user card before sending anything to the implementer. Thresholds and how "added by the previous round" is detected are decided in discuss.

Related: TASK-27 (enforce the review round cap in code). The tripwire fires before the cap is reached.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A first review with 5 or more BLOCKING findings makes the lead ask the user to simplify or patch before any fix is built
- [ ] #2 Findings in code added by the previous fix round make the lead ask the same question
- [ ] #3 The designer's report for a tripped round includes a simplify option with what it removes and costs
- [ ] #4 Below the thresholds, fix rounds work as today
<!-- AC:END -->
