---
id: TASK-46
title: A git submodule is not a task worktree
status: To Do
assignee: []
created_date: '2026-12-05T19:20:12Z'
labels:
  - plugin
milestone: m-1
dependencies: []
priority: low
ordinal: 46000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review finding (minor). In a submodule the common git dir is <super>/.git/modules/..., so findCheckout reports isTaskWorktree true and a primary checkout inside .git. Compare --git-dir with --git-common-dir instead.
<!-- SECTION:DESCRIPTION:END -->
