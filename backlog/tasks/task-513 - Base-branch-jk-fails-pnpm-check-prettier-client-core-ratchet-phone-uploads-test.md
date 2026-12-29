---
id: TASK-513
title: >-
  Base branch jk fails pnpm check (prettier, client-core ratchet, phone-uploads
  test)
status: To Do
assignee: []
created_date: '2026-12-27T09:14:09Z'
labels: []
dependencies: []
priority: high
type: bug
ordinal: 719000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while running PR #277 (TASK-506, Opus and Sonnet 5.6 defaults) on 2026-12-27. `pnpm check` fails on files PR #277 does not touch, and the last 5 "Fork CI" runs on jk failed (latest head 589d69baa).

Failures:
1. prettier --check fails on apps/ios/README.md (fails on origin/jk itself).
2. The client-core ratchet guard test ("the guard passes on the repository") flags apps/desktop/src/features/merge-queue/merge-queue-section.tsx and apps/desktop/src/threads/sidebar.tsx.
3. Desktop unit test apps/desktop/tests/unit/phone-uploads.spec.ts:162 fails.

Why it matters: every PR to jk inherits a red pnpm check and red CI.

Related tasks: TASK-506
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm check passes on jk
- [ ] #2 Fork CI passes on the jk head
<!-- AC:END -->
