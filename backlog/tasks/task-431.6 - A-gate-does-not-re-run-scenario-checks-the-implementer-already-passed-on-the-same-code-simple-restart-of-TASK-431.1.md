---
id: TASK-431.6
title: >-
  A gate does not re-run scenario checks the implementer already passed on the
  same code (simple restart of TASK-431.1)
status: Done
assignee: []
created_date: '2026-12-31T03:59:08Z'
updated_date: '2027-01-01T10:06:05Z'
labels:
  - lifecycle
  - gates
dependencies: []
parent_task_id: TASK-431
priority: high
type: enhancement
ordinal: 788000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the implementer runs every scenario check by hand before handing over, and the pr gate then runs them all again on the same commit, because only gate runs are recorded in the check ledger (recordRun is called only from runChecks in plugins/lifecycle/src/gates.ts). In TASK-360.9 this cost 86 s and 80 s of pure repeats per handover. Worker runs also have no time limit: one iOS run hung for 60 minutes.

This restarts TASK-431.1. Its first attempt (PR #183, closed) added a run_check tool and a tree-diff rule for "same code", and grew too complicated; the user stopped it: "I don't trust any of your solutions here, I think you're overcomplicating things." The user chose to rethink it from scratch.

Cheapest option to weigh first (found 2026-12-31 on jk): check_gate already runs the same runChecks as the gates and writes the ledger, with the gate's 30-minute limit. If the implementer's final pass before handover is check_gate with stage "pr" instead of running the commands by hand, set_stage then skips every check it passed on the same code. That may be mostly an instruction change: implementer.md, and the lead.md line that forbids check_gate with stage "pr" before set_stage. Build new code (a run_check tool, a new ledger key) only if this does not meet the need. If a ledger change is still needed, use the simplest form: one fingerprint of the files outside openspec/, and the newest result wins.

Context on jk now: check commands live in each change's tasks.md under `## Scenario checks` (PR #185, TASK-305.16). Fork CI runs pnpm check, the lifecycle tests, openspec validate, iOS lint and Rust checks on pull requests into jk.

Out of scope: whole-repo suites (TASK-431.2 and 431.4), re-running only checks whose inputs changed (TASK-431.3), check cost (TASK-431.5). The plugin stays generic.

Related tasks: TASK-431.1 (first attempt, replaced by this task), TASK-431.3 (waits on this), TASK-440.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After the implementer's final check pass, the pr gate on the same code (ignoring openspec/) runs none of the checks that passed in it
- [x] #2 A check that failed in that pass, or ran on uncommitted changes, still runs at the gate
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-31, finding from TASK-431.2: some designs end tasks.md with a step like "run every scenario check again" (archived change quiet-task-check asks for it twice; a text search finds similar wording in up to 19 of 332 archived changes). The pr gate then repeats those runs. This task should make that final pass the one the gate reuses (for example through check_gate with stage "pr"), and say in the designer's instructions how a design's final check step is written, so it is not a plain re-run.

OpenSpec change gate-reuses-implementer-checks, PR #336. Dropped in the confirmed understanding: criterion #3, "The implementer's check runs have the same time limit as the gate's checks". The logs showed that the longest hand-run commands were mostly large test runs and loops, not single scenario checks. The final pass through check_gate does have the gate's 30-minute limit. Back when a single scenario check hangs in a hand run again.

Also left out: a rule in the designer's instructions for how a final check step is written. In the evals the implementer used check_gate even when tasks.md asked for a final run of every check.

Evidence: with the new line the gate skipped every passed check in 10 of 10 eval runs, against 0 of 10 without. Total check runs were 60 against 59 (first eval, bar missed), then 55 against 60 (second eval, on #334's text, bar met). Criterion #2 is existing gate behaviour, unchanged.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #336: https://github.com/jkirsteins/pi-gui/pull/336
<!-- SECTION:FINAL_SUMMARY:END -->
