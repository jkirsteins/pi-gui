---
id: TASK-172
title: >-
  Lifecycle: require the smallest viable change - no embellishment, no
  future-proofing, no redundant scenarios
status: Done
assignee: []
created_date: '2026-12-06T22:15:25Z'
updated_date: '2026-12-11T16:41:43Z'
labels:
  - lifecycle
dependencies: []
parent_task_id: TASK-305
priority: high
type: enhancement
ordinal: 170000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
OpenSpec changes produced under the lifecycle plugin tend to grow beyond what the user asked for: extra requirements, future-proofing for hypothetical needs, and scenarios that restate each other. That makes changes slower to build and review, and harder to check against the user's intent. Each change should be the smallest viable change that satisfies the stated intent.

## Rule to enforce
- The spec holds the minimum set of requirements that fit the user's stated intent. No embellishment, no future-proofing.
- Scenarios are not redundant: no two scenarios prove the same behaviour. Beyond the main behaviour, scenarios only cover real potential edge cases.

## Open questions for discuss
- Should a gate reject a change that breaks the rule, or should the rule only be guidance to the change author? A gate only sees the written change, not the conversation, so decide what it judges "stated intent" against.
- Should the same rule apply to the pull request diff (no code beyond what the scenarios need)?
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The lifecycle instructs whoever writes a change to include only the minimum requirements that fit the stated intent, with no embellishment and no future-proofing
- [x] #2 The lifecycle instructs whoever writes a change that scenarios must not be redundant and, beyond the main behaviour, only cover potential edge cases
- [x] #3 A change with redundant scenarios or requirements beyond its stated intent is caught before build is approved
- [x] #4 Tests cover the new rules
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: designer-defaults-to-mvp-scope (draft PR #93). Decisions: binding scope = user's words + backlog AC; designer cuts the rest and lists the cuts; lead shows the cuts before approval; backlog filing keeps AC to the MVP; soft size note above SIZE_NOTE_THRESHOLD = 12 scenarios (justify, or propose vertical epic slices; the user decides); two judgement items added to the design checklist. No hard numeric limits.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #93 (change designer-defaults-to-mvp-scope). The designer cuts scope to the MVP by default. Only the user's words and the backlog task's acceptance criteria bind it, and it reports every cut. The lead shows the cuts and any size note before approval and adds scope only on the user's word. A new backlog task's acceptance criteria hold only the MVP. Above SIZE_NOTE_THRESHOLD = 12 scenarios, design.md needs a `## Size` section that justifies one change or proposes vertical epic slices, and the user decides; the gate is soft, with no hard limits. CHECKLISTS.design gains two judgement items: no redundant scenarios, and nothing beyond the proposal's why. Known limit, accepted by the user: a `## Size` line inside a code block satisfies the gate. Follow-ups: TASK-331, TASK-332.
<!-- SECTION:FINAL_SUMMARY:END -->
