---
id: TASK-573
title: The silence watch notices a task stuck in the Merge stage
status: To Do
assignee: []
created_date: '2027-01-01T03:17:21Z'
labels:
  - lifecycle
  - silence-watch
dependencies: []
references:
  - openspec/specs/silence-watch/spec.md
  - plugins/lifecycle/prompts/babysitter.md
priority: medium
type: bug
ordinal: 818000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: a task stuck in the Merge stage goes unnoticed. The silence watch (TASK-85, PR #331) reports a subtask when all its threads write nothing for 45 minutes. In the Merge stage the PR Babysitter wakes about every 10 minutes and writes that nothing changed, and the watch counts that as activity. So it never fires.

Seen on 2026-12-31: PRs #322, #327, #333 and #334 were stuck for 10 to 22 hours and the watch reported none of them. On TASK-473.7 the babysitter woke about 60 times in 10 hours with nothing to report.

User's words: "Didn't we merge code that prevents stuck tasks?"

The cause of those four stuck merges, a missing merge card for a conflicting pull request, is TASK-567. This task is about noticing a stuck merge with any other cause.

Proposal, not binding: do not count a babysitter wake-up that changed nothing as activity. A task that waits for the user on an open card, or waits in the merge queue, is not stuck.

Related tasks: TASK-567, TASK-85.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A task in the Merge stage whose only activity is babysitter wake-ups with no change is reported by the silence watch
- [ ] #2 A task that waits on an open card or in the merge queue is not reported
<!-- AC:END -->
