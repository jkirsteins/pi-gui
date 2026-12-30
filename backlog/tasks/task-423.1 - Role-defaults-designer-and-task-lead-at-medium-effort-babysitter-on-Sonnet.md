---
id: TASK-423.1
title: 'Role defaults: designer and task lead at medium effort, babysitter on Sonnet'
status: Done
assignee: []
created_date: '2026-12-16T12:11:24Z'
updated_date: '2026-12-16T12:44:12Z'
labels:
  - cost-optimization
  - lifecycle
dependencies: []
parent_task_id: TASK-423
priority: medium
type: enhancement
ordinal: 518000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Part of TASK-423 (read it for the measurements and sources).

Change the lifecycle role table (plugins/lifecycle/roles.json) and its spec (openspec/specs/role-models/spec.md) and tests:
- designer: claude-bridge/claude-opus-5-5, effort high -> medium. A lead can still raise a designer to high; the existing rule already requires a "Reason:" line on the second brief line for any effort above the role's default. Update lead.md's designer guidance so the lead knows when high is worth it (hard or broad designs, or a designer that failed a gate by skipping work).
- lead: claude-bridge/claude-opus-5-5, effort high -> medium. This covers single-task leads and subtask leads started by an epic workflow (prompts/workflow-lead.md); their merge is guarded by pi-gui's merge-ready code check, not the lead's judgment.
- babysitter: claude-bridge/claude-opus-5-5 -> claude-bridge/claude-sonnet-5-5, effort medium. Not lower than Sonnet: the babysitter may push small CI fixes.
Unchanged: implementer (Sonnet, medium), reviewer (GPT-6.2 Sol, high), gate (Opus, medium).

Expected effect: designer threads at medium used about 4 to 5x fewer tokens than at high in our logs; Anthropic reports Opus 5.5 at medium solves 93.1% vs 95.5% at high on SWE-bench Pro for about 27% less cost per solved task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A designer or lead resolved without an explicit effort runs at medium on Opus 5.5
- [ ] #2 A babysitter runs on claude-sonnet-5-5 at medium
- [ ] #3 A designer brief at high without a Reason line is refused, and with a Reason line is accepted
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: role-defaults-medium-effort

The table's lead entry (medium) has no effect on real lead threads yet: pi-gui starts task and subtask leads with the new-thread model and effort, and nothing applies roles.json's lead entry. Criterion #1 holds for the table lookup only, not as a real lead saving. A follow-up filed by the workflow thread under TASK-423 will apply it; TASK-423.2 waits on that follow-up.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #167: https://github.com/jkirsteins/pi-gui/pull/167
<!-- SECTION:FINAL_SUMMARY:END -->
