---
id: TASK-431.1
title: Check runs by workers count for the gates
status: To Do
assignee: []
created_date: '2026-12-17T07:55:02Z'
updated_date: '2027-01-01T10:06:21Z'
labels:
  - lifecycle
  - gates
dependencies: []
parent_task_id: TASK-431
priority: high
type: enhancement
ordinal: 550000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: only gates write to the check ledger. recordRun (plugins/lifecycle/src/ledger.ts) is called only from runChecks (src/gates.ts). So the pr gate runs again every scenario check that the implementer passed on the same commit a minute earlier. In TASK-360.9 this happened twice: 86 s and 80 s of pure repeats. Whole-repo suites (in pi-gui: pnpm check, the desktop unit suite, core e2e) are not tracked at all, so workers run them again and again.

The user decided on 2026-12-16 that whole-repo suites keep running locally, because CI does not run on pull requests into jk yet (TASK-35). They run once per code version, not repeatedly.

The design decides how a worker's run gets recorded, for example a lifecycle tool that runs a check through the ledger, or the plugin recording matching bash runs. Constraint: the plugin stays generic. The project names its own whole-repo suites, for example in openspec/lifecycle.json. The plugin hard-codes nothing pi-gui-specific (see TASK-206).

Parent TASK-431 holds the full measurements and causes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A scenario check that an implementer or babysitter passed on clean, committed code is recorded, and a gate on the same code (ignoring openspec/) does not run it again
- [ ] #2 A run on code with uncommitted changes, or with a command that differs from the scenario's Verified by command, is not recorded and never lets a gate skip
- [ ] #3 A failing run never lets a later run or gate skip the check
- [ ] #4 The project can name whole-repo suites, recorded the same way, and a worker asking to run one that already passed on the same code gets the recorded pass without a new run
- [ ] #5 The plugin contains nothing specific to pi-gui's suites, paths or CI
- [ ] #6 A check run through the recording mechanism has the same time limit as a gate's check, and a run that hits it counts as failed and names the limit
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-17: in TASK-360.31 an iOS run by the implementer hung for 60 minutes until the bash timeout. apps/ios/scripts/ios.mjs notes that xcodebuild sometimes hangs after the test summary. Gates already have CHECK_TIMEOUT_MS (src/gates.ts); runs by workers have no time limit. The user approved adding the time-limit criterion.

2026-12-17: picked up as OpenSpec change record-worker-check-runs. Flaky-test quarantine moved to TASK-431.2; no run durations in this task (user decision).

2026-12-17: first attempt stopped by the user to rethink (PR #183 closed, branch kept; change record-worker-check-runs not merged). What was built: a worker tool run_check that accepts only scenario check commands or suites named in openspec/lifecycle.json, shares one function with the gates, reuses a recorded pass on the same code, and runs with CHECK_TIMEOUT_MS. Why it stopped: the ledger decides 'same code' by git-diffing tree ids outside openspec/, which made recency between equivalent trees (pass on A, failure on openspec-only commit B) hard to specify; review needed two rewrites of the failing-run scenario, and the user found the result overcomplicated. Idea considered but not chosen: key ledger entries by a fingerprint of files outside openspec/, newest result per command and fingerprint wins. The user also said check commands should not live in specs (TASK-305.16).

2026-12-30 status check against origin/jk: still needed. recordRun is still called only from runChecks in src/gates.ts, so a gate re-runs checks a worker just passed on the same commit. Worker runs still have no time limit. The first attempt (change record-worker-check-runs, PR #183) was closed on 2026-12-17; the user chose to stop and rethink, because the tree-diff 'same code' logic got too convoluted. A restart should take the simplest form: one fingerprint of the files outside openspec/, newest result wins. Since PR #185 (TASK-305.16) the check commands live in each change's tasks.md under '## Scenario checks'.

2027-01-01: replaced. Its scenario-check part is delivered by TASK-431.6 (PR #336, merged): the implementer's final pass goes through check_gate, so the gate skips what passed. Its whole-repo suite part is covered by TASK-431.2 (PR #334, merged: suites run once per code version) and TASK-431.4 (skip suites CI runs). TASK-431.3 now depends on TASK-431.6. Its lead thread is stuck in the workflow; archive this task once that thread ends.
<!-- SECTION:NOTES:END -->
