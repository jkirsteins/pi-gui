---
id: TASK-423.2
title: A lead that runs an epic workflow works at high effort
status: Done
assignee: []
created_date: '2026-12-16T12:11:27Z'
updated_date: '2026-12-29T13:34:49Z'
labels:
  - cost-optimization
  - lifecycle
dependencies:
  - TASK-423.1
parent_task_id: TASK-423
priority: medium
type: enhancement
ordinal: 519000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Part of TASK-423. Waits on TASK-423.1, which lowers the lead default to medium.

The epic workflow thread is an ordinary lifecycle lead (role "lead") that runs a Backlog.md parent task as a workflow (propose_epic_plan, update_epic_plan, answer_subtask_question). It answers subtask leads' ask_user questions on the user's behalf when the epic makes the answer clear (decided_by "workflow"); a wrong answer flows into a subtask's design without the user seeing it. In our logs the 4 epic threads answered 101 questions and ran about 150 turns each, but together cost only about 2 to 3% of spend. So high effort is worth it there.

Wanted: while a lead runs an epic workflow (from the approved epic plan until the workflow ends), its effort is high; otherwise a lead runs at the role default. Subtask leads started by the workflow stay at the lead default (medium). Design must check how changing effort mid-thread affects the prompt cache through the claude-bridge (Claude Code docs say a subscription keeps the cache across effort changes for Opus 5.5 and Sonnet 5.5) and whether the user's own effort choice for the thread should win.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A lead whose epic workflow plan is approved runs its next turns at high effort
- [ ] #2 A subtask lead started by a workflow runs at the lead default effort
- [ ] #3 A lead with no workflow runs at the lead default effort
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #178: https://github.com/jkirsteins/pi-gui/pull/178
<!-- SECTION:FINAL_SUMMARY:END -->
