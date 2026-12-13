---
id: TASK-114
title: 'set_stage: refuse an empty or non-string backlog_task instead of ignoring it'
status: To Do
assignee: []
created_date: '2026-12-06T17:44:55Z'
updated_date: '2026-12-13T17:28:41Z'
labels:
  - lifecycle
dependencies: []
priority: low
type: bug
ordinal: 114000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #17 (change backlog-task-subtitle). In plugins/lifecycle/extensions/lifecycle.ts (around lines 513-519), set_stage silently ignores a backlog_task that is empty, whitespace-only or not a string. The backlog-task-link requirement says any value not in <PREFIX>-<number> form SHALL be refused, but no scenario covers these inputs. Decide whether to refuse them, or to reword the requirement so it covers only non-empty strings, and add a scenario either way.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:28:41Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
