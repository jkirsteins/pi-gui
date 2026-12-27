---
id: TASK-473.26
title: >-
  Shared core, slice C: thread actions come from the shared Rust core (desktop
  and phone)
status: To Do
assignee: []
created_date: '2026-12-26T12:48:24Z'
labels:
  - desktop
  - ios
  - architecture
dependencies:
  - TASK-473.17
  - TASK-473.25
parent_task_id: TASK-473
priority: high
type: feature
ordinal: 687000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: split out of TASK-473.17 (shared client core) because it was too big for one pull request. The user put the thread actions into the shared core's scope on 2026-12-26.
Scope: the thread actions (archive, restore, mark read, rename, pin, fork, remove project or worktree, Stop) are driven by crates/pi-client-core on desktop and phone, building on the thread list from slice B (TASK-473.25). Behaviour stays unchanged; TASK-473.16, .19 and .22 then make these actions optimistic in the core once. Follows principle P12 of TASK-473, and the core-first guard covers the moved code.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every listed thread action runs through the same Rust core code on desktop and phone
- [ ] #2 Existing desktop and phone tests for these actions still pass
- [ ] #3 The core-first guard fails if the moved action logic returns to TypeScript
<!-- AC:END -->
