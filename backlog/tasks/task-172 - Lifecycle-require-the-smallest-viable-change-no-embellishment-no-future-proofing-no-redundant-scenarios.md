---
id: TASK-172
title: >-
  Lifecycle: require the smallest viable change - no embellishment, no
  future-proofing, no redundant scenarios
status: To Do
assignee: []
created_date: '2026-12-06T22:15:25Z'
labels:
  - lifecycle
dependencies: []
references:
  - plugins/lifecycle/prompts/always.md
  - plugins/lifecycle/prompts/lead.md
  - plugins/lifecycle/src/gate-agent.ts
priority: high
type: enhancement
ordinal: 170000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
OpenSpec changes produced by the lifecycle tend to grow beyond what the user asked for: extra requirements, future-proofing, and scenarios that restate each other. Each change should be the smallest viable change that satisfies the stated intent.

## What
Modify the lifecycle plugin (plugins/lifecycle) so that a change must be the smallest viable change that fits the requirements:
- The spec holds the minimum set of requirements that fit the user's stated intent. Do not embellish. Do not add future-proofing or requirements for hypothetical needs.
- Scenarios are not redundant: no two scenarios prove the same behaviour. Beyond the main behaviour, scenarios only cover real potential edge cases.

## Likely touch points
- plugins/lifecycle/prompts/always.md (contract rules) and/or plugins/lifecycle/prompts/lead.md (Discuss/Design guidance) - state the rule for whoever writes the change.
- plugins/lifecycle/src/gate-agent.ts CHECKLISTS for the build (design) gate - add fixed checklist items so the independent check rejects a change with requirements beyond the stated intent or with redundant scenarios. Existing items there: observable outcomes, proposal coverage, no untested assumptions.
- Possibly the bundled openspec-propose skill in plugins/lifecycle/skills, if it encourages broad specs.
- Tests under plugins/lifecycle/test that pin prompt text / checklist contents.

## Open questions for discuss
- Should the design gate enforce this (checklist item that can fail), or only prompt guidance? Enforcement is stronger but the gate agent has no record of the user's stated intent beyond the proposal - decide what it compares against.
- Does the same rule apply to the PR-stage diff check (no code beyond the scenarios), or is the existing "every changed file serves the proposal" item enough?
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Lifecycle prompts tell the change author to write the smallest viable change: minimum requirements that fit the stated intent, no embellishment, no future-proofing
- [ ] #2 Lifecycle prompts tell the change author that scenarios must not be redundant and beyond the main behaviour only cover potential edge cases
- [ ] #3 The design-to-build gate checklist rejects a change whose scenarios are redundant or whose requirements go beyond the proposal's stated intent
- [ ] #4 Plugin tests cover the new prompt rules and checklist items
<!-- AC:END -->
