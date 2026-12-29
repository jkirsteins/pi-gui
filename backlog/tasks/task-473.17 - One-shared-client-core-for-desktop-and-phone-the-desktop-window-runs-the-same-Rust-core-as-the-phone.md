---
id: TASK-473.17
title: >-
  One shared client core for desktop and phone: the desktop window runs the same
  Rust core as the phone
status: Done
assignee: []
created_date: '2026-12-26T03:31:51Z'
updated_date: '2026-12-27T00:47:11Z'
labels:
  - desktop
  - ios
  - remote
  - architecture
dependencies:
  - TASK-473.5
parent_task_id: TASK-473
priority: high
type: feature
ordinal: 669000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user decided the desktop and the phone are not treated separately: same functionality, same code. Today the desktop window keeps its client state in TypeScript (composer drafts in use-composer-draft-sync.ts, the selected transcript in the renderer) while the phone keeps it in the Rust core crates/pi-remote-core. Every feel fix in TASK-473 (optimistic messages, client ids, message states, drafts, transcript cache and merge, reconnect) would otherwise be built twice and drift apart. The desktop main process already loads Rust through crates/pi-remote-node (napi), so Rust on the desktop is a proven path.
Scope (foundation only, no new feel yet):
- The client logic that both surfaces share lives in one Rust core: per-thread drafts, outgoing messages, the open thread's transcript with paging and merge, and the composer state. The phone keeps using it as today.
- The desktop window uses the same core. The designer picks the binding (through main with napi, or WebAssembly in the renderer) and records why, keeping the renderer/main/preload boundary tight (AGENTS.md).
- A test-only fake desktop host with controllable latency (delay, hold until released, fail) that the core's tests on both surfaces use. Demo mode is removed by TASK-473.5, so this is the only desktop-free test seam.
- Behaviour stays as it is today on both surfaces; later subtasks of TASK-473 change it in the core once.
Decided with the user on 2026-12-26 in the TASK-473 workflow thread.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The desktop window and the phone get drafts, outgoing messages and the open transcript from the same Rust core code
- [ ] #2 A test can delay, hold and fail the fake desktop host's replies, and the same core tests run for both surfaces
- [ ] #3 Existing desktop and phone composer and transcript tests still pass
- [ ] #4 The thread list and thread actions come from the same Rust core code on desktop and phone
- [ ] #5 The rule that new client features go into the core, not TypeScript, is recorded in the specs and enforced by a check where possible
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: shared-client-core. Shape decided 2026-12-26: option A, a new shared Rust client-state core used by the phone core and the desktop window, each fed by a thin adapter.

2026-12-26 user decisions: (1) scope adds the thread list and thread actions (archive, restore, mark read, rename, pin, fork, remove project or worktree, Stop). Cards, the message queue, pickers and settings stay per surface for now. (2) Standing rule, user's words: "We need to make sure new features are added in the core btw we should never extend anything specifically in typescript." The desktop window's TypeScript is a thin view over the core.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #270: https://github.com/jkirsteins/pi-gui/pull/270
<!-- SECTION:FINAL_SUMMARY:END -->
