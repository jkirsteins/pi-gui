---
id: TASK-539
title: >-
  git push can end without updating GitHub while the long pre-push hook runs
  (SSH idle timeout)
status: To Do
assignee: []
created_date: '2026-12-29T08:16:21Z'
labels:
  - agents
  - git
  - bug
dependencies: []
priority: high
type: bug
ordinal: 755000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-473.26 implementer (epic TASK-473). The repository's pre-push hook runs long checks before the push. While it runs, the SSH connection to GitHub seems to time out, and `git push` finishes without updating the remote branch. SSH keep-alive (ServerAliveInterval) avoids it. An agent can then believe its work is pushed when it is not: CI runs on old code, or the work sits only on this machine, which breaks the lifecycle's "always push" rule silently.
Scope: make a push that did not land impossible to miss, for example by keeping the SSH connection alive during the hook, running the hook's checks before the connection opens, or checking after the push that the remote branch has the local commit and failing loudly if not. Related: TASK-88 (catch unpushed work when a turn ends).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A push whose hook runs longer than the SSH idle timeout either lands or fails with a clear error, never ends silently without updating the remote
- [ ] #2 A test or reproducible script shows the case
<!-- AC:END -->
