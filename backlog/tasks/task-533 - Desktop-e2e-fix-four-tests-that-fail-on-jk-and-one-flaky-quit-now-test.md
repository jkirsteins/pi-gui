---
id: TASK-533
title: 'Desktop e2e: fix four tests that fail on jk and one flaky quit-now test'
status: To Do
assignee: []
created_date: '2026-12-29T01:20:45Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 749000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: these desktop e2e tests fail the same way on a clean origin/jk checkout. Found during the review of PR #296 (TASK-530, color-coded transcript event boxes), which did not cause them:
- extension-custom-messages "show like terminal pi": the sidebar shows the thread as unseen.
- runtime-process "a family runtime crash leaves shared MCP servers...": Shared A missing.
- sidebar-quick-answers "merge from the sidebar joins the merge queue": the queue row is missing.
- thread-pause "pause and quit waits for the step": wrong composer draft.
Also flaky: thread-pause "quit now during the wait" (2 of 3 fail under load; passed in a clean jk run).

Logs: seven-base.log and seven-mine.log in the TASK-530 scratch folder (deleted with that worktree).

Related tasks: TASK-530.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The four listed tests pass on jk
- [ ] #2 thread-pause "quit now during the wait" passes reliably in repeated runs
<!-- AC:END -->
