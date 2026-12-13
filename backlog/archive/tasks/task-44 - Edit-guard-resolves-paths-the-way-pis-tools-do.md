---
id: TASK-44
title: Edit guard resolves paths the way pi's tools do
status: To Do
assignee: []
created_date: '2026-12-05T19:20:11Z'
updated_date: '2026-12-13T17:15:15Z'
labels:
  - plugin
  - gates
milestone: m-1
dependencies: []
priority: medium
ordinal: 44000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review finding (minor). The guard resolves a path with path.resolve, but pi strips a leading '@', expands '~' and does not follow symlinks. So '~/spike/a.ts' and '@openspec/x.md' are refused wrongly, '/tmp/wt/src/a.ts' is allowed when the root is '/private/tmp/wt', and a symlink under openspec/ can point at code. Fix: normalise as pi does and realpath the nearest existing ancestor.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:15:15Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-237, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
