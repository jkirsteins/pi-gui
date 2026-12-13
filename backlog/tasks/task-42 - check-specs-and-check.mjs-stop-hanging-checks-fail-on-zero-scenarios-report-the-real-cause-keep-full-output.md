---
id: TASK-42
title: >-
  check-specs and check.mjs: stop hanging checks, fail on zero scenarios, report
  the real cause, keep full output
status: To Do
assignee: []
created_date: '2026-12-05T18:26:19Z'
updated_date: '2026-12-13T17:44:47Z'
labels:
  - lifecycle
  - review-note
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/1
priority: medium
type: enhancement
ordinal: 42000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #1 (change add-check-specs-command): `plugins/lifecycle/bin/check-specs.mjs` runs each "Verified by" command with no timeout, so a single hanging check hangs the whole run, and in CI the job hangs until the runner's own limit. The build gate in src/gates.ts already gives each check 30 minutes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A check that runs longer than a fixed limit is stopped and its scenario is reported as failed, saying it timed out
- [ ] #2 Covered by a named test in plugins/lifecycle/test/check-specs.test.ts and a scenario in the spec-checks spec
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-37: check-specs fails when it finds no scenarios
`plugins/lifecycle/bin/check-specs.mjs` uses the working directory as the repository root. Started from the wrong folder (or with openspec/specs missing), it finds zero scenarios and exits 0, which reads as "all specs hold" while nothing was checked. The agreed behaviour in change add-check-specs-command did not cover this case, so it was left out of scope.

Acceptance criteria of TASK-37:
- [ ] #1 Run where openspec/specs is missing or has no scenarios, the command exits non-zero and says no scenarios were found
- [ ] #2 Covered by a named test in plugins/lifecycle/test/check-specs.test.ts with a matching scenario in the spec-checks spec

### TASK-40: check-specs says why a check could not run or was killed
Review note on PR #1 (change add-check-specs-command): when a check's process cannot be started or is killed by a signal, `plugins/lifecycle/bin/check-specs.mjs` reports it as `exited 1` and prints nothing about the real cause, which makes such failures hard to diagnose.

Acceptance criteria of TASK-40:
- [ ] #1 A check killed by a signal is reported with the signal name instead of an exit code
- [ ] #2 A check whose process could not be started is reported with the start error
- [ ] #3 Covered by named tests in plugins/lifecycle/test/check-specs.test.ts

### TASK-41: check.mjs keeps large test output intact
Review note on PR #1: the existing scenario runner `plugins/lifecycle/bin/check.mjs` uses spawnSync's default 1 MiB output limit and calls process.exit right after writing to stdout/stderr. On macOS, with output going to a pipe, that cuts the output at 64 KiB, and a test file printing more than 1 MiB is reported as failing. PR #1 fixed the same two problems in the new check-specs.mjs but left check.mjs unchanged because it was out of scope.

Acceptance criteria of TASK-41:
- [ ] #1 A passing named test whose file prints more than 1 MiB still passes through check.mjs
- [ ] #2 The whole output of a failing named test reaches the caller when stdout and stderr are pipes
- [ ] #3 Covered by named tests in plugins/lifecycle/test/check.test.ts
<!-- SECTION:NOTES:END -->
