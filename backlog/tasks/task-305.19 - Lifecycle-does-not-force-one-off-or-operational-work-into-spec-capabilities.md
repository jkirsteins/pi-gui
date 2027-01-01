---
id: TASK-305.19
title: Lifecycle does not force one-off or operational work into spec capabilities
status: Done
assignee: []
created_date: '2026-12-16T22:45:02Z'
updated_date: '2027-01-01T06:27:57Z'
labels:
  - lifecycle
dependencies:
  - TASK-305.16
parent_task_id: TASK-305
priority: medium
type: enhancement
ordinal: 542000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
The lifecycle forces work into OpenSpec capabilities that are not needed and are not a good fit. A Spec change's design gate fails when the change has zero scenarios, and the design checklist requires that everything the proposal changes is covered by at least one scenario. So release steps, docs, deployments and one-off user confirmations must be written as capability requirements, and they merge into openspec/specs for good.

Example (user, 2026-12-16): change ios-testflight-release added a new capability dogfood-release. Its "requirements" were a TestFlight release command, a README section that lists signing keys, and "the TASK-360.10 notes hold the line Dogfooding confirmed by the user". None of that is durable product behaviour; it is release work and its acceptance. The user: it "makes no sense as a spec requirement, capability, or scenario".

## Decisions so far
- Capability specs hold only durable, observable product behaviour.
- One-off and operational work (releases, deployments, docs, data fixes, user confirmations) and its acceptance checks do not become capabilities or scenarios. Automated acceptance checks for such work still exist and the gates still run them; they live with the change, not in openspec/specs.
- A Spec task whose work is partly operational keeps scenarios only for its behavioural part. A task with no behavioural part at all fits a Plan task.

## Scope
The lifecycle plugin runs in many repositories, so the rule must stay generic. Removing or rewriting capabilities already in openspec/specs (such as dogfood-release once merged) is out of scope.

Waits on TASK-305.16: that task moves check commands out of specs into the change's tasks.md and makes the gates read them from there; operational checks need the same home.

Related tasks: TASK-305 (parent epic), TASK-305.16 (checks live in tasks.md), TASK-305.18 (how scenarios are written), TASK-360.10 (source of the example).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Whoever writes a change under the lifecycle is instructed that capability specs hold only durable product behaviour, and that one-off or operational work goes in the change as tasks, not in a capability
- [ ] #2 The gates pass a change with no scenarios only when it is marked as having no specs, and the design approval card says that it has no specs and why
- [ ] #3 The independent design check refuses a requirement or scenario that describes one-off or operational work, and refuses a product behaviour change that no scenario covers
- [ ] #4 Tests cover the new instructions, gate rules and card text
- [ ] #5 An eval on the real design check model shows, per case, how often the check judges skipped specs correctly, and every case meets the pass bar
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: one-off-work-outside-specs. Understanding confirmed 2027-01-01. Dropped by the user's choice: acceptance checks for operational work that run at the PR and merge gates (old criteria 2 and 3). Reason: the simpler rule solves the problem; bring it back when one-off work is reported as done but was not. Added: the design approval card says plainly when a change has no specs and why, with no extra card. Plan tasks no longer exist, so work with no behaviour uses OpenSpec's skip_specs marker.

Added by the user 2027-01-01: "Run evals to make sure we reliably determine spec skips".
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #343: https://github.com/jkirsteins/pi-gui/pull/343
<!-- SECTION:FINAL_SUMMARY:END -->
