---
id: TASK-305.15
title: Lifecycle review blocks only against a review bar fixed at design time
status: Done
assignee: []
created_date: '2026-12-13T18:31:43Z'
updated_date: '2026-12-13T19:22:27Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-305
priority: high
type: enhancement
ordinal: 438000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
Lifecycle tasks in other projects (ragetetris, 2026-12-13: "Garbage name labels" PR #4 and "iPhone wrapped results" PR #6) spend most of their time in review rounds. The cause is verification creep. The reviewer breaks the code in a new way (an ad-hoc mutation), sees a scenario's check still pass and files a BLOCKING finding. The designer accepts nearly every finding. Each fix adds lines that the next pass attacks. A cosmetic label fade ended up needing a simulator test that measures on-screen pixel brightness. The open door is in plugins/lifecycle/prompts/reviewer.md: "A check that cannot fail, or that tests something weaker than the scenario, is BLOCKING." It has no upper bound.

## Decisions (user, 2026-12-13)
- The proof bar is fixed at design time. design.md becomes required for Spec tasks, with a "## Review bar" section written by the designer. It says what the checks prove and what they exclude, and anything excluded is an accepted risk. The approval card shows the bar. An edit to the bar after approval is noticed like an edit to the specs: it needs re-approval or a contract amendment.
- Default to NOTE. A finding is BLOCKING only when it is on lines the PR changed and it is one of these: a demonstrated defect (failing test or run reproduction); a precise code argument that names a reachable trigger, the broken invariant and the material consequence (for races and data loss that running cannot show); a check that misses a failure the review bar covers, shown by running it; a security problem; a named repository rule broken. A mutation the reviewer invents outside the bar, and anything else, is a NOTE and becomes a backlog task.
- The designer must state why each accepted finding blocks under these rules before accepting it, and refutes findings outside the bar.
- This replaces the TASK-305 epic goal "all findings stay blocking" and the TASK-305.3 line "reviewer.md keeps its own mutation checks".
- Moving "Verified by" lines out of the capability specs is a separate task (filed next), not this one.

## Evidence
An independent review (Codex, given no history) compared the scope with OpenSpec docs/concepts.md, GitHub Spec Kit templates, Kiro docs/specs/correctness, Cucumber "Writing better Gherkin" and Google eng-practices code review guides. It agreed with the review bar and asked for the "precise code argument" path in the blocking rules, citing Google: concurrency defects are "very hard to detect by just running the code".

Related tasks: TASK-305 (parent epic), TASK-305.3 (implementer mutation check), TASK-305.4 (review tripwire), TASK-27 (round cap in code).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The design gate of a Spec task fails when design.md or its ## Review bar section is missing
- [ ] #2 The design approval card shows the change's review bar
- [ ] #3 Editing the review bar after approval is detected the same way as editing an approved spec
- [ ] #4 reviewer.md allows BLOCKING only for: a demonstrated defect, a precise code argument with trigger, invariant and consequence, a check missing a failure the bar covers, a security problem, or a named repository rule; everything else is a NOTE
- [ ] #5 designer.md requires a blocking justification under these rules before accepting a finding, and lead.md uses the same blocking rules
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: review-bar-blocking-rules
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #124: https://github.com/jkirsteins/pi-gui/pull/124
<!-- SECTION:FINAL_SUMMARY:END -->
