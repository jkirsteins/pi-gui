---
id: TASK-442
title: 'Epic: pi-gui desktop rebuilt in Rust'
status: To Do
assignee: []
created_date: '2026-12-17T16:32:38Z'
updated_date: '2026-12-31T14:48:29Z'
labels:
  - rust
  - architecture
  - epic
dependencies: []
priority: high
type: feature
ordinal: 576000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The user's long-term goal is to move pi-gui off Electron and TypeScript onto Rust (stated in epic TASK-360, decision 4). The user asked on 2026-12-17 for a desktop Rust rewrite epic that collects this work.

Rust already exists in the repo from the iOS companion epic (TASK-360):
- `crates/pi-remote-protocol`: shared wire types, Noise encryption and framing.
- `crates/pi-remote-core`: the Crux client core for the phone, including markdown, syntax highlighting, and (from TASK-360.33) Mermaid rendering with merman.
- `crates/pi-remote-node`: a napi-rs addon that the desktop loads in a utility process.

The desktop is still Electron with a React renderer, over pi-mono (TypeScript/Node).

Approach: the feasibility spike (first subtask, formerly TASK-216) decides go / no-go / partial and the migration path. Meanwhile, pieces that already exist in the shared Rust core can move to the desktop one at a time where that pays off on its own, such as Mermaid rendering with merman.

Not an epic workflow yet. The user decides when to run it.

Related tasks: TASK-360, TASK-281, TASK-187, TASK-147
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A feasibility report gives a go / no-go / partial recommendation and a migration path for rebuilding the pi-gui desktop in Rust
- [ ] #2 Desktop pieces that the shared Rust core already provides are moved to Rust where the subtasks show it pays off
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Result of the feasibility study TASK-442.1, 2026-12-31 (doc-5): partial go. No single rewrite. TASK-563 first builds a shared TypeScript host; this epic then moves host pieces to Rust one at a time (order to consider: process supervision, storage of the catalog and threads, the runtime protocol). Proposed limit per piece: at least 200 MB less host memory after a day of real use, or a host stall of 500 ms or more removed. The window stays on Electron and pi stays the agent base for now. This is a recommendation; the user has not yet confirmed a change of this epic's scope.
<!-- SECTION:NOTES:END -->
