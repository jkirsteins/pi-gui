---
id: TASK-305.1
title: >-
  Amend the contract in review: delta approval card, check ledger, full re-check
  before ready
status: Done
assignee: []
created_date: '2026-12-10T13:05:35Z'
updated_date: '2026-12-11T13:55:28Z'
labels:
  - lifecycle
dependencies:
  - TASK-297
parent_task_id: TASK-305
priority: high
type: feature
ordinal: 321000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
When a review fix changes an approved scenario, the task goes back to design, the user sees the whole contract again, and build -> pr -> review repeat, with every scenario check re-run. In "Recap on merge and archive cards" (PR #73) a one-line scenario fix made that whole trip. Code-only review fixes, on the other hand, are never re-checked before the pull request is marked ready.

## Contract
OpenSpec change `review-contract-amendments`, designed in the pi-gui worktree task "Faster review fix rounds" (23 scenarios, design gate passing, waiting for user approval). Builds on TASK-297 (approved copy, delta comparison, Changes tab) and starts after it merges into jk.
- New lead-only tool `amend_contract({ reason })`: the task stays in review. Script gate, an independent model check of the delta against proposal.md and the approved specs, then only the added and reworded checks run, then a card with only the delta.
- Check ledger `.pi/task/checks.json`: command, exit code, HEAD tree; a check that passed on the same code (ignoring `openspec/`) is not run again.
- The monitor gate runs every scenario check on the final code and refuses specs that differ from the approved fingerprint.
- Plan tasks: the card shows only the plan diff.
- A real-model eval (92 calls, results in the change's design.md, section Eval) backs the direction.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A contract change in review stays in review and shows a card with only the delta
- [x] #2 The monitor gate runs every scenario check that has not passed on the final code
- [x] #3 A check that passed on the same code is not run again
- [x] #4 Edited specs that were not amended block the monitor gate
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change `review-contract-amendments`, worktree task "Faster review fix rounds". Design approved 2026-12-10 (23 scenarios). Build waits for TASK-297 (PR #74) to merge into jk.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #88 (merge commit bf25c3b4). OpenSpec change `review-contract-amendments`, archived as `openspec/changes/archive/2026-12-11-review-contract-amendments/`.
- New lead-only tool `amend_contract({ reason })`: a contract change found in review stays in review. It snapshots the change and the approved copy once, runs the script gate and an independent model check of the delta, runs only the added and reworded checks, and shows TASK-297's card cut to the changes. Plan tasks get a plan-diff card.
- Check ledger `.pi/task/checks.json`: a check that passed on the same HEAD tree (ignoring `openspec/`) is not run again by the pr or monitor gates.
- The monitor gate runs every scenario check on the final code and refuses specs that differ from the approved fingerprint, also after archiving. The fingerprint now covers REMOVED-only spec files.
- The designer may edit delta specs in review. The ledger is protected from direct edits. The lead and designer prompts describe amending in review.
- Backed by a real-model eval (92 calls) recorded in the change's design.md.
Review: 8 BLOCKING fixed in one round; 9 NOTEs filed as TASK-305.5 to 305.11, plus comments on TASK-253 and TASK-106.
<!-- SECTION:FINAL_SUMMARY:END -->
