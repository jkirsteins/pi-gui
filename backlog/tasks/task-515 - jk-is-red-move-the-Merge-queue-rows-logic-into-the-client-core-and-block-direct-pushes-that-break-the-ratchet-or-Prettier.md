---
id: TASK-515
title: >-
  jk is red: move the Merge queue row's logic into the client core and block
  direct pushes that break the ratchet or Prettier
status: Done
assignee: []
created_date: '2026-12-27T09:58:40Z'
updated_date: '2026-12-27T11:54:53Z'
labels: []
dependencies: []
priority: high
type: bug
ordinal: 721000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The base branch jk fails pnpm check in Fork CI since 0632a5c5e (runs 52076499845, 52077655335, 52077906906, 52078261623, 52080018238). Two causes: (1) Prettier fails on apps/ios/README.md (306b8e1e4 lengthened a table row without re-padding). (2) The client-core ratchet (scripts/check-client-core-owner.mjs) fails: apps/desktop/src/features/merge-queue/merge-queue-section.tsx decisions 2 -> 9, React state hooks 0 -> 2; apps/desktop/src/features/threads/sidebar.tsx decisions 304 -> 308. The commits 169af60df, 4a7fa81e8, 50c3040e7 (always visible Merge queue row) were pushed straight to jk, and the pre-push hook (scripts/git-hooks.mjs) checks only Swift and Rust, so neither check ran. The ratchet itself did not change after them (c16eb6041 came first).

Decision (user): do not raise the baseline. Move the row's client state and display decisions (open state, clock, summary, marks, merged-row openable) into crates/pi-client-core and have the desktop show what the core gives. Also make pre-push run the ratchet and Prettier on pushed files. Out of scope: the iOS app, PR #260. When jk is green, tell the lead of 'Phone glass UI and Settings' (PR #260 waits on it).

Related tasks: TASK-473.17, TASK-143
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm check passes on jk and Fork CI is green, with no raised count in scripts/client-core-ratchet.json
- [ ] #2 The Merge queue row's state and decisions live in crates/pi-client-core with Rust tests, and the row looks and behaves the same
- [ ] #3 The pre-push hook blocks a push that breaks the client-core ratchet or Prettier
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Plan task (lifecycle), worktree jk-fails-the-clien-c9ec1e.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #282: https://github.com/jkirsteins/pi-gui/pull/282
<!-- SECTION:FINAL_SUMMARY:END -->
