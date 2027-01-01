---
id: TASK-568
title: The merge card comes back after a typed "not yet" answer and loops
status: To Do
assignee: []
created_date: '2026-12-31T13:47:22Z'
labels:
  - lifecycle
  - merge-queue
dependencies: []
references:
  - plugins/lifecycle/extensions/lifecycle.ts
  - https://github.com/jkirsteins/pi-gui/pull/336
priority: medium
type: bug
ordinal: 807000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: a merge card answered with "wait" comes back at once, again and again. In an epic workflow a pull request often has to wait for another one, so the workflow lead answers the same card repeatedly, and each round uses model time.

Seen on 2026-12-31 with TASK-431.6, PR #336, which waits for PR #334. The workflow lead typed "Not yet ..." and the card came back; it counted four answers. One answer asked not to show the card again until #334 is merged. The lead has no way to do that except to turn the pull request into a draft.

Cause, read in the code and not reproduced in a test (plugins/lifecycle/extensions/lifecycle.ts):
- offerMerge: a typed answer that is none of the options is sent to the lead as a merge-not-yet message with triggerTurn: true. "Not yet" with a note does the same.
- settleMonitor: when the lead's turn ends and the pull request is ready, it calls offerMerge again.
- Nothing stores that the answer was "wait". "Not yet" with no text starts no turn, but the card still comes back after any later turn of the lead, for example after a worker's report.

Workaround: gh pr ready <number> --undo, and gh pr ready <number> when the wait is over.

Proposal, not binding: remember a "not yet" for the pull request and do not offer the card again by itself. The lead brings it back with set_stage into monitor, or the user types "merge". Decide whether a new head commit also brings it back.

Out of scope: when the card shows for a conflicting pull request (TASK-567).

Related tasks: TASK-567, TASK-431.6 (where it was found).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a typed answer that is not a Merge option, the merge card does not come back by itself when the lead's turn ends
- [ ] #2 After "Not yet", the merge card does not come back by itself when a worker's report ends a turn of the lead
- [ ] #3 The lead can show the merge card again when the wait is over
<!-- AC:END -->
