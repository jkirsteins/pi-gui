---
id: TASK-431.3
title: Gates re-run only the checks whose inputs changed
status: Done
assignee: []
created_date: '2026-12-17T07:55:35Z'
updated_date: '2027-01-01T10:27:47Z'
labels:
  - lifecycle
  - gates
dependencies:
  - TASK-431.6
parent_task_id: TASK-431
priority: high
type: enhancement
ordinal: 552000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: passedOnSameCode (plugins/lifecycle/src/ledger.ts) skips a check only when the whole tree outside openspec/ is unchanged. So a base-branch merge or one small review fix re-runs every scenario check at the gates. In TASK-360.9 the review fixes touched 8 desktop TypeScript files, and the monitor gate still re-ran all 7 untouched checks (75 s), including the Rust protocol check (node scripts/check-cargo-test.mjs pi-remote-protocol ...), which those files cannot affect.

This is the risky part of TASK-431: a wrong input set skips a check that should have run. CI does not run on pull requests into jk (TASK-35), and Rust is not in CI at all (TASK-367), so nothing else would catch it. The design must test, in spikes, how each check's inputs are found. Examples: declared per scenario or per project, derived from the test runner, or recorded at run time. When the inputs are unknown, the check must run.

Waits on TASK-431.1, which changes the same ledger code. The plugin stays generic (TASK-206 constraint).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a code change, a gate runs again only the checks whose inputs changed, and keeps the earlier pass of the others
- [ ] #2 A check whose inputs cannot be determined runs, so no check is skipped on a guess
- [ ] #3 In a test repository, a change only to TypeScript files does not re-run a Rust check, and a change to a Rust file does re-run it
- [ ] #4 A base-branch merge that touches none of a check's inputs does not re-run that check
- [ ] #5 The plugin contains nothing specific to pi-gui's languages, paths or suites
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-30 status check against origin/jk: still a gap. passedOnSameCode (src/ledger.ts) still skips a check only when the whole tree outside openspec/ is unchanged. This is the risky part of the epic; do it after 431.1 has a simple ledger.

2027-01-01: now depends on TASK-431.6 (merged, PR #336), which replaced TASK-431.1. On jk the gate ledger is unchanged: passedOnSameCode still treats any change outside openspec/ as new code. The implementer's final pass now goes through check_gate, so the ledger holds its passes.

2027-01-01, correction to the description: CI now runs on pull requests into jk (Fork CI: pnpm check, lifecycle tests, openspec validate, ios lint and rust check, all required), so Rust is covered in CI. The desktop core e2e shards and iOS simulator UI tests still run only locally. The user requires evals before prompt changes, and asks for the smallest change that works.

2027-01-01: closed without building (user decision, through the workflow thread). None of the acceptance criteria were built.

Measured by replaying the pi-gui gate runs from 2026-12-15 to 2027-01-01 (161 tasks, about 3,500 check runs) against the commits at each gate. Time per check is an estimate: each gate's real time was split by type of check.
- All gate checks: about 1,870 min. Re-runs after a code change: about 1,010 min.
- Folder rules per type of check would save about 80 min (8% of re-run time, about 30 s per task). They skip 176 of 1,870 re-runs.
- Folder rules plus test-file rules would save about 160 min (16%, about 1 min per task).
- Re-run time is mostly desktop e2e (about 460 min) and iOS (about 270 min). Desktop e2e starts the whole app, so almost any app change is an input.
- Gate runs after a base merge: the rules saved 0 min. The merge queue's base update runs no local checks.
- 13 monitor gate runs failed on a scenario check. Real bugs and flaky tests were not told apart.

Why not built: a project list to maintain and the risk of a silently skipped check (CI does not run desktop e2e or iOS simulator tests), for 30 to 60 s per task. Look at it again when a project often has fixes in one language while its slow checks are in another.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed without a merge: Measured and not built, by the user's decision. In a replay of 161 pi-gui tasks, folder rules would save about 8% of re-run time (about 30 s per task, estimated), at the risk of silently skipping a check that should run.
<!-- SECTION:FINAL_SUMMARY:END -->
