---
id: TASK-546
title: >-
  Flaky lifecycle test: process-group kill test stops the command before it
  prints "started"
status: To Do
assignee: []
created_date: '2026-12-29T14:20:39Z'
labels:
  - lifecycle
  - testing
dependencies: []
priority: low
type: bug
ordinal: 762000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by TASK-473.29 (PR #306, epic TASK-473). Fork CI job "lifecycle tests" failed once and passed on rerun of the same commit (run https://github.com/jkirsteins/pi-gui/actions/runs/52536292582, attempt 1). Test: "a timeout or a stop kills the whole process group of the command" in plugins/lifecycle/test/exec.test.ts. It starts a shell command, stops it after half a second, and expects "started" in the output; the output was empty. Likely cause (not proven): on a busy machine the shell needed more than half a second to start, so it was stopped before printing. A random failure here can hold up any PR into jk.
Scope: wait until the command has printed "started" before stopping it, instead of a fixed half second. No added sleeps or longer timeouts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test stops the command only after it printed "started", and passes 20 runs in a row under load
<!-- AC:END -->
