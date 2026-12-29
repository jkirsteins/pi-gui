---
id: TASK-473.25
title: >-
  Shared core, slice B: the thread list comes from the shared Rust core (desktop
  and phone)
status: Done
assignee: []
created_date: '2026-12-26T12:48:10Z'
updated_date: '2026-12-29T02:59:04Z'
labels:
  - desktop
  - ios
  - architecture
dependencies:
  - TASK-473.17
parent_task_id: TASK-473
priority: high
type: feature
ordinal: 686000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: split out of TASK-473.17 (shared client core) because it was too big for one pull request. The user put the thread list into the shared core's scope on 2026-12-26. The desktop's thread list logic is about 2000 lines of TypeScript (thread groups, recency, task threads, workflow order) and needs its own design pass.
Scope: the thread list (rows, grouping, recency, task and workflow ordering, child threads) comes from crates/pi-client-core on desktop (WebAssembly in the renderer, as decided in TASK-473.17) and phone. Behaviour stays unchanged. Follows principle P12 of TASK-473: no new client logic in TypeScript, and the core-first guard from TASK-473.17 covers the moved code.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The desktop and phone thread lists come from the same Rust core code
- [ ] #2 Existing desktop and phone thread list tests still pass
- [ ] #3 The core-first guard fails if the moved thread list logic returns to TypeScript
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
From the TASK-473.17 lead (2026-12-26): about 2000 lines of TypeScript to port: thread-groups, recency, task-threads, workflow-order, and parts of workflow-cards and workflow-progress. Main's phone projection also uses the core. Needs its own design pass for the JSON input and row reuse. Decided in TASK-473.17: the window runs the core as WebAssembly in the renderer; Rust and wasm-bindgen-cli are desktop build requirements; the core-first guard ratchets every .ts and .tsx file under apps/desktop/src.

OpenSpec change: thread-list-from-shared-core. Scope confirmed 2026-12-28 in the workflow thread: everything moves, including card routing (workflow-cards) and epic order (workflow-order, workflow-progress). The layout of the epic board stays in TypeScript and uses the moved rules. Thread actions stay with TASK-473.26.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PR #298 merged into jk. The thread list, card routing and epic order rules moved from apps/desktop/contracts TypeScript into crates/pi-client-core. The window and main use them through pi-client-wasm, and pi-remote-core calls them directly; the phone's own copies are gone. Behaviour is unchanged, proven by 200 stored digests of the old TypeScript, the existing tests and the shared suite on both surfaces. The core-first guard covers the moved files. List builds are 2 to 3 times faster at 300 to 1,000 threads.
<!-- SECTION:FINAL_SUMMARY:END -->
