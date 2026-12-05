---
id: TASK-44
title: Edit guard resolves paths the way pi's tools do
status: To Do
assignee: []
created_date: '2026-12-05T19:20:11Z'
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
