---
id: TASK-440
title: Lifecycle worker prompts repeat the run_check instruction line
status: To Do
assignee: []
created_date: '2026-12-17T12:33:03Z'
labels:
  - lifecycle
dependencies: []
priority: low
type: chore
ordinal: 569000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from TASK-431.1 (PR #183, change record-worker-check-runs): plugins/lifecycle/prompts/implementer.md:7 and plugins/lifecycle/prompts/babysitter.md:24 each repeat the exact run_check instruction on the preceding line. The design called for one line per prompt. Remove the duplicate line in each file.

Related tasks: TASK-431.1, TASK-431.2 (role instructions; may touch the same lines).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 implementer.md and babysitter.md each contain the run_check instruction exactly once
<!-- AC:END -->
