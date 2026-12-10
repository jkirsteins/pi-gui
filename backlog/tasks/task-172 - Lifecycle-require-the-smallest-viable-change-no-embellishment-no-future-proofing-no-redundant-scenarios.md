---
id: TASK-172
parent_task_id: TASK-305
title: >-
  Lifecycle: require the smallest viable change - no embellishment, no
  future-proofing, no redundant scenarios
status: To Do
assignee: []
created_date: '2026-12-06T22:15:25Z'
updated_date: '2026-12-06T22:16:07Z'
labels:
  - lifecycle
dependencies: []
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
- [ ] #1 The lifecycle instructs whoever writes a change to include only the minimum requirements that fit the stated intent, with no embellishment and no future-proofing
- [ ] #2 The lifecycle instructs whoever writes a change that scenarios must not be redundant and, beyond the main behaviour, only cover potential edge cases
- [ ] #3 A change with redundant scenarios or requirements beyond its stated intent is caught before build is approved
- [ ] #4 Tests cover the new rules
<!-- AC:END -->
