---
id: TASK-46
title: A git submodule is not a task worktree
status: To Do
assignee: []
created_date: '2026-12-05T19:20:12Z'
updated_date: '2026-12-13T17:26:38Z'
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

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:26:38Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
