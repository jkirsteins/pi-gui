---
id: TASK-364.1
title: Epic-workflow Electron tests pass reliably in whole-file runs under load
status: To Do
assignee: []
created_date: '2026-12-14T10:22:32Z'
updated_date: '2026-12-16T09:18:46Z'
labels:
  - desktop
  - testing
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/132
  - apps/desktop/tests/core/epic-workflow.spec.ts
parent_task_id: TASK-364
priority: high
type: bug
ordinal: 448000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: full runs of apps/desktop/tests/core/epic-workflow.spec.ts fail now and then on a 5000 ms expect timeout. The test that fails is a different one each time. Every workflow task runs this file, so each lead has to prove the failure was already on jk before it can trust its own results.

Found 2026-12-14 by the implementer of PR #132 (named workflow milestones, https://github.com/jkirsteins/pi-gui/pull/132), while it checked a failure during review.

Evidence:
- PR #132 head 22364456: 8 full-file runs, 2 failed. The failures were "step toggles belong to one workflow" (output not kept) and "a lead's question is answered through the workflow thread". The second was an expect.poll timeout at epic-workflow.spec.ts:827, waiting for the lead's "Question id:" message to reach the workflow thread. That test took 13.0 s in the failing run and 6.8-7.5 s otherwise.
- Clean origin/jk 38e4ef9e: 8 full-file runs, 1 failed. "a task worktree thread runs its project's epic as a workflow" failed with "The Start thread click did not register ... Timeout: 5000ms".
- Run alone with --repeat-each 12, "step toggles belong to one workflow" and "a lead's question is answered" passed 24 of 24 on both sides.
- The machine load average was 22 to 328 during these runs, because other agents were running tests.

The cause is inferred, not proven: waits that run out under load in whole-file runs. Possibly related to TASK-281.13 (selectSession returns before the composer accepts typing) and TASK-358 (the fake backlog CLI MCP card). Fix the cause, not the wait time: no added sleeps or longer timeouts (see TASK-240).

Related tasks: TASK-364 (parent), TASK-281.13, TASK-358, TASK-240.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The full epic-workflow.spec.ts passes 10 whole-file runs in a row on a clean jk checkout, including under parallel test load
- [ ] #2 Each fix removes a race or waits for an app state; no sleep is added and no timeout is raised
<!-- AC:END -->
