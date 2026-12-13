---
id: TASK-194
title: 'Formatter-only reflows in lifecycle.ts and gates.ts from PR #40'
status: To Do
assignee: []
created_date: '2026-12-06T23:51:55Z'
updated_date: '2026-12-13T17:18:21Z'
labels:
  - lifecycle
dependencies: []
priority: low
type: chore
ordinal: 191000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #40: plugins/lifecycle/extensions/lifecycle.ts:920-950 and plugins/lifecycle/src/gates.ts:212-217 contain formatter-only reflows unrelated to that change. They are harmless. Check whether the lifecycle plugin files are covered by `pnpm format:check`. If not, add them so reflows stop leaking into unrelated PRs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 plugins/lifecycle source files are either covered by the repository format check or explicitly excluded, and the choice is documented in docs/ci-baseline.md
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:18:21Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-268, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
