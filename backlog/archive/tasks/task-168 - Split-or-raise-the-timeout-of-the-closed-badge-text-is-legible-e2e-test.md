---
id: TASK-168
title: Split or raise the timeout of the "closed badge text is legible" e2e test
status: To Do
assignee: []
created_date: '2026-12-06T22:10:43Z'
updated_date: '2026-12-13T17:31:12Z'
labels:
  - tests
  - desktop
dependencies: []
priority: low
type: chore
ordinal: 166000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #37 (OpenSpec change close-task-without-merging). In apps/desktop/tests/core/sidebar-stage-badge.spec.ts, the test "closed badge text is legible" launches Electron twice (light and dark) across every theme preset under one 180 s timeout. On a cold start that can time out. The implementer also saw one cold-start launch timeout in the existing light-mode legibility test. Split the test per appearance or raise its timeout to match the other multi-preset tests (300 s).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The closed badge legibility check runs within its timeout on a cold start, either split per appearance or with a raised timeout
- [ ] #2 The Verified-by command in the sidebar-stage-badge spec still selects the test(s)
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:31:12Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
