---
id: TASK-305.17
title: Keep a failing gate check's test artifacts so the cause can be found
status: To Do
assignee: []
created_date: '2026-12-15T15:54:53Z'
updated_date: '2026-12-29T21:28:13Z'
labels:
  - lifecycle
  - gates
dependencies: []
references:
  - plugins/lifecycle/src/gates.ts
  - plugins/lifecycle/src/exec.ts
parent_task_id: TASK-305
priority: medium
type: bug
ordinal: 478000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Split out of TASK-91 on 2026-12-15 (TASK-91 keeps progress, cancel and timeouts). This is the full text of TASK-241, which the 2026-12-13 backlog trim had merged into TASK-91.

Related tasks: TASK-91, TASK-241, TASK-147

## Keep a failing gate check's test artifacts so the cause can be found

Why: the build -> pr gate runs every scenario's Verified by command one after another. When a check fails, the evidence it left (for example a Playwright trace under apps/desktop/test-results) is often wiped by the next command, because Playwright clears its output folder at the start of every run. Seen 2026-12-08 in TASK-147 (PR #49): a core scenario failed in the gate run, its trace.zip path was printed, but the file was gone before the implementer could read it, and the failure never reproduced. The fix had to be found by reading code, with no proof it was the cause.

The lifecycle plugin must stay generic: it must not know about Playwright or pi-gui folder names. A project could name its artifact folders, or the gate could snapshot files a failing command reported or changed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a gate run in which a check fails, the artifacts that check produced are still available, and the gate output says where
- [ ] #2 Later checks in the same gate run cannot delete or overwrite a failed check's kept artifacts
- [ ] #3 The lifecycle plugin contains nothing specific to one test runner or to pi-gui; what to keep is configured by the project or found generically
- [ ] #4 Kept artifacts do not pile up without bound across gate runs
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Dropped on 2026-12-29 in discuss, before any design or code. The user asked: "Why do we need to keep evidence? The next phase can assume it is entered in good faith", and then chose "Drop it". Only one case is recorded (TASK-147, PR #49), and TASK-431 cuts the gate's repeated check runs. Bring it back if a check that fails only sometimes loses its artifacts again. Cheapest approach found: the gate gives each check its own artifact folder through an environment variable, deletes it on a pass and names it on a failure; the project's test config writes there.
<!-- SECTION:NOTES:END -->
