---
id: TASK-584.8
title: >-
  Measure where a host's load comes from: gate and check runs, or commands the
  agents run on their own
status: To Do
assignee: []
created_date: '2027-01-01T19:19:34Z'
labels:
  - performance
  - runtime
dependencies: []
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
parent_task_id: TASK-584
priority: medium
type: spike
ordinal: 844000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: TASK-584.7 proposes that tests and builds leave the host for an executor. Its cheapest form hooks into the lifecycle's gate and check runs, which the host starts in code. But agents also run tests and builds on their own, in the shell tool, and those stay on the host unless the agent uses a tool for it. How the load splits between the two is not known (backlog doc-6, section 15). The user's words (2027-01-01): "Laptop is frequently overloaded".

Measure on the user's Mac during normal work with several tasks running. Known from TASK-187: the load comes from tool child processes, and a load average of about 550 was seen.

This is a measurement, not a feature. Its result sizes TASK-584.7 and says whether a tool for agents is needed.

Read TASK-584 and doc-6 (section 17 first) before starting.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A report gives, for at least one working day with several tasks running, the share of processor time from gate and check runs, from commands agents ran in the shell tool, and from the rest
- [ ] #2 The report names the ten heaviest kinds of command
- [ ] #3 The report says whether moving only gate and check runs to an executor would relieve the host, and TASK-584.7 is updated with that
<!-- AC:END -->
