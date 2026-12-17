---
id: TASK-431.2
title: Role instructions stop asking for repeat check runs
status: To Do
assignee: []
created_date: '2026-12-17T07:55:16Z'
labels:
  - lifecycle
dependencies:
  - TASK-431.1
parent_task_id: TASK-431
priority: high
type: enhancement
ordinal: 551000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the role prompts tell roles to run checks that the gates run anyway, and to re-run everything after small changes. In TASK-360.9 the lead asked the implementer to re-run all 7 scenario checks after only the spec under openspec/ was restored. The user had to stop it.

Lines to change (plugins/lifecycle/prompts on jk):
- implementer.md line 6: "After each scenario passes: run the repository's baseline checks". Whole-repo suites should run once, before handing over for the pr gate.
- babysitter.md lines 11 and 23: re-run every scenario check after any push.
- lead.md line 101: "After code changes from review fixes, every check runs once more." Nothing stops the lead from asking workers for re-runs.
- always.md rule 5: "After implementing, run the checks yourself" needs to stay consistent with the above.

This waits on TASK-431.1, because the instructions should tell workers to run checks through its recording mechanism. Until TASK-35 makes CI run on pull requests, whole-repo suites stay local, once per code version (user decision, 2026-12-16).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 No role instruction tells a role to run or re-run checks after a change that touched only files under openspec/
- [ ] #2 The lead's instructions forbid asking a worker to run checks that a gate will run, and no longer say every check runs once more after review fixes
- [ ] #3 The implementer's instructions run whole-repo suites once before handing over for the pr gate, not after each scenario, and again only if the code changed since
- [ ] #4 The babysitter's instructions re-run only checks whose result is not already recorded for the pushed code, not every scenario check
- [ ] #5 Prompt tests in plugins/lifecycle/test/prompts.test.ts assert the new lines and the absence of the removed ones
<!-- AC:END -->
