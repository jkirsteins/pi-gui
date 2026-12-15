---
id: TASK-398
title: Enforce the 3-attempt caps in code
status: To Do
assignee: []
created_date: '2026-12-15T17:09:59Z'
labels:
  - lifecycle
  - gates
  - plugin
dependencies: []
priority: medium
type: feature
ordinal: 481000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
The lifecycle plugin (plugins/lifecycle) has two caps that exist only in prompts today, so a model can talk itself past them. The design rule is that anything that must always hold is enforced by code, not by a prompt.

## The two caps
- Build: after 3 failed set_stage attempts to pr on one scenario, the lead stops and asks the user (prompts/lead.md, Build section).
- PR Babysitter: at most 3 attempts per distinct CI failure (prompts/babysitter.md).

## Context
TASK-27 enforces the review fix round cap (at most 2 fix rounds) in code: a lead-only start_fix_round tool records the round count in the task state file (.pi-gui/bundled-plugins/lifecycle/state.json, written only by the plugin, survives restart) and refuses a third round, telling the lead to hand the remaining list to the user. These two caps were left out of TASK-27 on the user's decision (2026-12-15). A similar mechanism may fit here, but how to count attempts (per scenario check, per distinct CI failure) and what the code does at the cap are open and decided in discuss.

Related tasks: TASK-27
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After 3 failed gate attempts on one scenario, a 4th is refused by code and the refusal tells the lead to ask the user
- [ ] #2 After 3 attempts on one distinct CI failure, the PR Babysitter's next attempt on that failure is refused by code
- [ ] #3 The attempt counts are read from a file in the worktree and survive an app restart
<!-- AC:END -->
