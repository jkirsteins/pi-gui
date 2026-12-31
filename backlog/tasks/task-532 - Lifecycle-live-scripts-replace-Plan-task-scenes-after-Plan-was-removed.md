---
id: TASK-532
title: 'Lifecycle live scripts: replace Plan task scenes after Plan was removed'
status: To Do
assignee: []
created_date: '2026-12-28T23:10:52Z'
labels:
  - lifecycle
  - test
dependencies: []
priority: low
ordinal: 748000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: TASK-526 (Freeform threads, PR #293) removed the Plan task kind. Two manual live scripts that jk added at the same time still set up a Plan task (state `kind: "plan"` and a `plan.md` file):
- `plugins/lifecycle/test/live/ask-reason.live.mjs` (around line 237)
- `plugins/lifecycle/test/live/check-retries.live.mjs` (around line 137)

A saved Plan state now loads as a normal Lifecycle task, so the scripts still run, but their scenes describe a task kind that no longer exists. CI does not run them.

Related tasks: TASK-526.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Neither script writes kind "plan" or a plan.md, and each scene uses a Lifecycle task
<!-- AC:END -->
