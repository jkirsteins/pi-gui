---
id: TASK-431
title: >-
  Lifecycle: a scenario check that already passed on the same code is never run
  again
status: To Do
assignee: []
created_date: '2026-12-16T17:20:26Z'
labels:
  - lifecycle
  - cost-optimization
dependencies: []
priority: high
type: bug
ordinal: 537000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the lifecycle runs the same scenario checks over and over. Many checks are slow end-to-end Electron runs, so every extra run costs minutes of wall time and model turns. The user called this out in strong terms ("STOP RUNNING SO MANY GODDAMN REDUNDANT CHECKS").

Trigger (2026-12-16, lead of TASK-360.9 "Answer cards...", review stage): the designer restored spec files, so only files under openspec/ changed. The lead then told the implementer to "commit the restored spec, push, and re-run the 7 scenario checks". The user said "don't re-run scenario checks if the spec didn't change". The lead dropped the re-run, but then said the monitor gate will run the checks again anyway, because the code changed in this review round.

Where the redundant runs come from (found in plugins/lifecycle on jk):
1. The roles are told to run checks themselves, but those runs do not count for the gates. In prompts/always.md, rule 5 says "After implementing, run the checks yourself". The implementer runs each scenario's check. prompts/babysitter.md (lines 11 and 23) re-runs every scenario check after anything it pushes. The lead also asks workers for re-runs on its own initiative, as in the trigger above. Only gate runs are recorded: recordRun in src/ledger.ts is called only from runChecks in src/gates.ts. So the pr gate runs again a check the implementer just ran on the same commit.
2. The ledger's "same code" test is coarse. passedOnSameCode (src/ledger.ts) skips a check only when the whole tree outside openspec/ is unchanged. So one small review fix runs every check again at the monitor gate, including checks for scenarios the fix cannot affect. prompts/lead.md line 101 says this outright: "After code changes from review fixes, every check runs once more."
3. Nothing in the lead's instructions forbids asking a worker for a re-run that a gate will do anyway, or one after a change that touched only openspec/.

Scope for the MVP: points 1 and 3, so that a check never runs twice on the same code. Point 2, narrowing the cache key to each check's inputs, is a possible follow-up. File it only if the user asks.

Related tasks: TASK-305.1 (added the check ledger and the full re-check before ready), TASK-423 (cut lifecycle token cost), TASK-360.9 (the task where this happened).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The lead's instructions forbid asking a worker to run or re-run scenario checks that a gate will run, and forbid any re-run after a change that touched only files under openspec/
- [ ] #2 A scenario check that passed on a given tree, whoever ran it (implementer, babysitter or a gate), is not run again on that same tree (ignoring openspec/) by a gate or by any role
- [ ] #3 No role instruction (always.md, implementer.md, babysitter.md, lead.md) tells a role to re-run all scenario checks after a push or a review fix when a gate will run them anyway
<!-- AC:END -->
