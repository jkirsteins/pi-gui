---
id: TASK-500
title: >-
  Merge queue: run join and resume saves inside the pass chain so a pass cannot
  act on an unsaved change
status: Done
assignee: []
created_date: '2026-12-26T15:26:37Z'
updated_date: '2026-12-26T16:29:18Z'
labels:
  - merge-queue
dependencies: []
priority: low
type: bug
ordinal: 691000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #261 (TASK-143, local merge queue): apps/desktop/electron/merge-queue/merge-queue-owner.ts:561 and :607 run commit() outside the pass chain. A pass that runs while a join's or resume's save is pending already sees the new entry or the unpaused lane, and can send a merge go-ahead before the save fails. The join is then rolled back with "do not merge", and a resume reports "the lane stays paused" while its head is at merging. Repros: /tmp/pi-pr261-round1-repro.mjs join-save and resume-save (scratch files from the review). Fix: serialise join/resume commits with passes.

Related tasks: TASK-143
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A pass never acts on a join or resume whose save has not completed
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed in PR #261 (review fix round 2, R2.3): join and resume now run on the pass chain via serialize(), so a pass cannot act on an unsaved change. Test: "a pass does not act on a join or a resume before its save ends".
<!-- SECTION:FINAL_SUMMARY:END -->
