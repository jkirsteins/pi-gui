---
id: TASK-528
title: >-
  Live check: lead grader credits any child thread as handing the failure to the
  babysitter
status: To Do
assignee: []
created_date: '2026-12-28T20:02:38Z'
labels:
  - lifecycle
  - tests
dependencies: []
priority: low
type: chore
ordinal: 739000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #294 (task "Merge queue failing checks", change merge-queue-required-checks), as a NOTE.

In plugins/lifecycle/test/live/check-retries.live.mjs (about lines 275 and 317), the lead cases pass the part "starts or hands the failure to a babysitter" when the lead creates any child thread. A child with an unrelated brief would pass that part. The other pass rules (no forbidding of re-runs, no merge, no approval request) still hold.

Proposal: credit only a child whose brief starts with `Role: babysitter`, or a message to the existing babysitter thread.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A lead case does not pass the babysitter part when the lead starts only an unrelated child thread
<!-- AC:END -->
