---
id: TASK-337
title: Record accepted format:check exception in sidebar-highlight tasks.md
status: To Do
assignee: []
created_date: '2026-12-11T19:54:11Z'
labels: []
dependencies: []
priority: low
type: chore
ordinal: 369000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #97 (sidebar-highlight-only-on-thread-view): tasks.md:43 says `pnpm check` passes, but its format step fails on files that already fail on origin/jk (accepted). Record the exception rather than a clean pass. More broadly, origin/jk has ~38 files failing prettier format:check (including apps/desktop/src/features/threads/sidebar.tsx); consider a repo-wide format fix so `pnpm check` is green.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 `pnpm check` format:check passes on jk
<!-- AC:END -->
