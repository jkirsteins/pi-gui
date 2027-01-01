---
id: TASK-305.20
title: Clean up the existing specs into concise behavioural contracts
status: In Progress
assignee: []
created_date: '2026-12-31T04:00:05Z'
updated_date: '2027-01-01T06:40:45Z'
labels:
  - lifecycle
dependencies:
  - TASK-305.18
parent_task_id: TASK-305
priority: medium
type: chore
ordinal: 789000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
The specs in openspec/specs read like automated tests, not behavioural contracts. They carry fixture values, input permutations, internal call assertions and long AND chains, so they are long, brittle and hard to read.

The user's words (2026-12-31): "I want existing specs cleaned up too. Remove overly granular specs and simplify the rest to be atomic."

## Rules to apply (the user's words, 2026-12-16)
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

## Size (measured 2026-12-31 in the TASK-305.18 worktree)
147 capability specs, 1370 requirements, 2322 scenarios, about 358,000 words. A script flagged 1397 scenarios in 137 specs: over 100 words (813), 3 or more AND lines (344), 5 or more quoted or code literals (1223), or a source file name or function call (295). One scenario can match several signs. This is a rough estimate with errors both ways: in a sample of 10 scenarios it did not flag, several still read like tests. Expect nearly every spec to change. Largest by scenarios: remote-client-core 127, desktop-remote-api 86, user-questions 81, epic-workflow 79, action-feedback 77, role-instructions 74, ios-app 69.

## Decisions confirmed by the user on the TASK-305.18 understanding card
- Split from TASK-305.18, which adds the writing rules and the design check. This task starts after that one is merged.
- Do it in several pull requests, grouped by area. One pull request is too big to review, and other tasks change specs almost every day.
- Remove spec text, not automated tests.
- Keep the meaning of each product rule. When a spec and the app disagree, report it to the user and do not change it silently.
- Only this repository's specs.

Related tasks: TASK-305 (parent epic), TASK-305.18 (the rules and the check), TASK-305.19 (what belongs in a spec at all).

## Scope of this task (the user's choice on a card, 2027-01-01)
The cleanup is split into 7 areas, one pull request each. This task does the first area: epic-workflow, merge-queue, project-runs, sub-thread-cards, child-thread-control, child-completion-notice, child-restart-status, child-thread-identity, silence-watch, same-project-threads, start-thread-tool, thread-messages, base-branch-sync, task-pull-requests, worker-model-switch, task-workers. The other areas are sibling subtasks of TASK-305 that wait for this one.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In the 16 specs of this area, each requirement states one observable behaviour and each scenario covers one case, following the nine writing rules
- [ ] #2 An independent comparison of the old and new text finds no product rule or important edge case lost without the user's agreement
- [ ] #3 No spec of this area has a `Verified by` line
- [ ] #4 Every spec of this area passes strict OpenSpec validation
- [ ] #5 Every other spec under openspec/specs belongs to exactly one sibling subtask
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Found by TASK-305.18 (PR #333) on 2026-12-31: jk has 52 old `- **Verified by:**` lines again, in 10 files under openspec/specs: epic-workflow 15, process-containment 8, thread-activity-line 8, sub-thread-cards 7, composer-send 5, desktop-test-model 4, worktree-removal 2, desktop-remote-api 1, lead-decisions 1, user-questions 1. This breaks the design-gate requirement "Main specs carry no checks". Cause: changes written in the old format were archived after the TASK-305.16 cleanup of 2026-12-30. Three open changes on jk still have such lines and may add more when they are archived: instant-list-and-project-actions, true-send-result, worker-pills. Count again when this task starts. The user chose to add this here instead of filing a separate task.

OpenSpec change: clean-epic-workflow-specs. Understanding confirmed by the user on 2027-01-01. The old criteria covered all specs; they now cover the first area only, because one lifecycle task makes one pull request. The other areas moved to sibling subtasks: TASK-305.21, TASK-305.22, TASK-305.23, TASK-305.24, TASK-305.25, TASK-305.26. Measured 2027-01-01: 154 specs, 2463 scenarios, about 383,000 words.
<!-- SECTION:NOTES:END -->
