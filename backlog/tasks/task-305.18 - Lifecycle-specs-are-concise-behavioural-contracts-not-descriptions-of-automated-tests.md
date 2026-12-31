---
id: TASK-305.18
title: >-
  Lifecycle specs are concise behavioural contracts, not descriptions of
  automated tests
status: In Progress
assignee: []
created_date: '2026-12-16T17:18:19Z'
updated_date: '2026-12-31T04:00:07Z'
labels:
  - lifecycle
dependencies:
  - TASK-305.16
parent_task_id: TASK-305
priority: medium
type: enhancement
ordinal: 536000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
OpenSpec changes written under the lifecycle plugin are too granular and read like descriptions of automated tests, not behavioural contracts. Scenarios carry arbitrary fixture values, exhaustive input permutations, assertions about internal calls, and AND chains that bolt unrelated test cases together. Bug fixes append a regression-test scenario instead of amending the behaviour they broke. These specs merge into openspec/specs and stay there, so they are long, brittle, and hard to read as a statement of how the product behaves.

## Guidance to adopt (user's words, 2026-12-16)
Write OpenSpec specifications as durable, concise behavioural contracts, not as descriptions of automated tests.
- Each requirement should describe one observable behaviour.
- Each scenario should cover one coherent behavioural case.
- Use AND only to extend the preceding condition, action or outcome, not to append unrelated test cases.
- Avoid arbitrary test fixture values, exhaustive input permutations, internal call assertions and test execution commands.
- Include exact numerical limits only when they represent meaningful product or protocol constraints.
- Define shared constraints centrally rather than repeating them across scenarios.
- Preserve important edge cases without reproducing the mechanics of their automated tests.
- Prefer the smallest specification that unambiguously captures the intended behaviour.
- When fixing a bug, amend the underlying behavioural contract rather than mechanically appending a regression test description.

## Scope
The lifecycle plugin runs in many repositories, so the guidance must stay generic. Rewriting the specs already in openspec/specs is out of scope (a possible separate task).

Waits on TASK-305.16: that task moves the "Verified by" check commands out of the specs into tasks.md, which the "no test execution commands" rule needs, and it touches the same designer instructions and design checklist.

Related tasks: TASK-305 (parent epic), TASK-305.16 (Verified by lines out of specs), TASK-172 (done: smallest viable change, no redundant scenarios).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Whoever writes an OpenSpec change under the lifecycle is instructed with the spec-writing guidance in this task
- [ ] #2 The design check before build flags a change whose scenarios read as test descriptions (fixture values, input permutations, internal call assertions, unrelated AND clauses, regression-test scenarios for a bug fix)
- [ ] #3 A change that follows the guidance passes the design check unchanged
- [ ] #4 Tests cover the new instructions and checklist items
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Related tasks: TASK-305.19 (sibling: the lifecycle must not force one-off or operational work into capabilities). This task covers how scenarios are written; TASK-305.19 covers what belongs in a spec at all.

OpenSpec change: concise-behaviour-specs. The user confirmed the understanding on 2026-12-31. The user asked for the existing specs to be cleaned up too and approved a split: this task adds the writing rules and the independent check (also for contract changes in review); the cleanup is its own subtask under TASK-305 that waits on this task.
<!-- SECTION:NOTES:END -->
