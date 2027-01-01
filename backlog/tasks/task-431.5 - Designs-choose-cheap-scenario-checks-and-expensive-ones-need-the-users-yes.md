---
id: TASK-431.5
title: Designs choose cheap scenario checks, and expensive ones need the user's yes
status: Done
assignee: []
created_date: '2026-12-17T11:15:32Z'
updated_date: '2026-12-31T04:32:27Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-431
priority: high
type: enhancement
ordinal: 566000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the design decides which checks a task runs, and every later stage runs them. In TASK-360.31 (iOS theme, layout and sidebar, PR #176) the design asked for: a layout matrix of 4 configurations (small and large iPhone, light and dark, large text), value-by-value theme and type-scale checks, and colour pixel checks. The implementer then spent about 5.8 hours on 51 local iOS simulator runs, while the task was still in design. The user had to step in ("you have been testing for a straight year"). The lead cut it to 4 scenarios: checks 1 to 3 share one simulator run on the default device, plus one existing Rust test. iOS is not in CI (TASK-367), so every such run is local.

Nothing in the designer's instructions or the design gate weighs what a check costs. The user decided on 2026-12-17 that expensive checks need their explicit yes.

Related: TASK-305.18 (specs are concise behavioural contracts), TASK-305.16 (scenario checks live in tasks.md), TASK-206 (prove a check in CI). Parent TASK-431 holds the full measurements. The plugin stays generic: the project, not the plugin, says which of its checks are expensive.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each scenario check in a design states roughly how long it takes
- [ ] #2 The designer's instructions prefer one cheap check per behaviour, and checks that share a slow setup (for example a simulator or app launch) share one run
- [ ] #3 A design with an expensive check (a device or appearance matrix, pixel checks, a full UI suite, or a check the project marks as expensive) shows each one on the design approval card, and the design is approved only with the user's explicit yes to them
- [ ] #4 The plugin contains nothing specific to pi-gui, iOS or its suites; the project names what counts as expensive
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: cheap-scenario-checks

2026-12-30 status check against origin/jk: PR #184 (draft, change cheap-scenario-checks) has had no update since 2026-12-17. It is built on 'Verified by' lines in specs, which PR #185 (TASK-305.16) removed; check commands now live in tasks.md under '## Scenario checks'. The PR needs a rework to put the Takes and Expensive lines in that mapping, or a restart. The need is unchanged: no lifecycle code on jk weighs check cost, and the designer prompt has no cost guidance.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #184: https://github.com/jkirsteins/pi-gui/pull/184
<!-- SECTION:FINAL_SUMMARY:END -->
