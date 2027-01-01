---
id: TASK-562
title: >-
  Design check question 1 falsely refuses a change because of old scenarios it
  only carries along
status: To Do
assignee: []
created_date: '2026-12-31T05:20:51Z'
labels:
  - lifecycle
dependencies:
  - TASK-305.18
priority: low
type: bug
ordinal: 791000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
Question 1 of the independent design check (the `design` list of CHECKLISTS in plugins/lifecycle/src/gate-agent.ts) asks whether each scenario's check command could fail if the behaviour were wrong. A change that modifies a requirement must repeat all of its old scenarios, so question 1 judges old scenarios that the change did not touch. It can then refuse a good change. A refusal costs time and can push the designer to edit unrelated old text. It does not let bad work through.

## Evidence
Found by TASK-305.18 (PR #333) on 2026-12-31. In a trial on the real gate model (Sonnet 5.6 at low effort), a change that should pass was refused in 2 of 10 runs on question 1. It carried old test-like scenarios plus one concise new one (case O1 in the design.md of the change concise-behaviour-specs). This is one made-up case: how often it happens in real work is not known.

## Notes for a fix (a proposal)
- TASK-305.18 adds a computed list of new and reworded scenarios to the design check's input (`new-scenarios.md`, `newScenariosFile` in plugins/lifecycle/src/design-changes.ts). A fix can use it.
- That list ignores check commands. A fix must still catch an old scenario whose check command got weaker.

Related tasks: TASK-305.18 (adds the list; source of this finding).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The design check does not refuse a change because of an old scenario whose text and check command the change leaves as they are
- [ ] #2 The design check still refuses an old scenario whose check command the change makes unable to fail
<!-- AC:END -->
