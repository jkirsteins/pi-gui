---
id: TASK-112
title: Drop the double cast in startup-selection unit test fixtures
status: To Do
assignee: []
created_date: '2026-12-06T17:33:15Z'
updated_date: '2026-12-13T17:28:27Z'
labels: []
dependencies: []
priority: low
type: chore
ordinal: 112000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #16: apps/desktop/tests/unit/startup-selection.spec.ts builds WorkspaceRecord with `as unknown as WorkspaceRecord`, hiding missing required fields from type checks. Use a small typed fixture, or narrow `startupSelection`'s parameter type with Pick<>.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:28:27Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
