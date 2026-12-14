---
id: TASK-368
title: >-
  Add the upstream Apache-2.0 license and change notice for the copied Crux
  counter sources
status: To Do
assignee: []
created_date: '2026-12-14T09:58:31Z'
labels:
  - remote
  - rust
  - licensing
dependencies: []
priority: low
type: chore
ordinal: 447000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #128 (TASK-360.1, change remote-foundation). The spike under `spikes/remote-foundation/crux-ios/` copies and adapts the counter example from redbadger/crux at tag `crux_core-v0.20.0`, which is Apache-2.0 licensed. The PR adds no upstream LICENSE copy or modification notice, and the spike crate inherits the root MIT metadata from the Cargo workspace.

Fix: add the upstream Apache-2.0 license text (or NOTICE) in the spike folder, mark the adapted files as modified from upstream, and set the spike crate's `license` metadata to match.

Related tasks: TASK-360.1, TASK-360.7 (the real Crux core, which may copy example code again).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The copied Crux sources under spikes/remote-foundation/crux-ios/ carry the upstream Apache-2.0 license text and a notice that they were modified, and the spike crate's license metadata matches
<!-- AC:END -->
