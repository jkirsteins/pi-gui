---
id: TASK-112
title: Drop the double cast in startup-selection unit test fixtures
status: To Do
assignee: []
created_date: '2026-12-06T17:33:15Z'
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
