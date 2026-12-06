---
id: TASK-129
title: >-
  Fix failing core test: attention-needed notification and blue dot for a
  focused different session
status: To Do
assignee: []
created_date: '2026-12-06T18:54:43Z'
labels:
  - tests
  - desktop
dependencies: []
priority: medium
type: bug
ordinal: 129000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The core test `test:core:notifications` "logs an attention-needed notification and blue dot for a focused different session" fails on origin/jk. It expects the sidebar indicator to be "running" but finds "waiting". The implementer of mcp-inline-sign-in-card (PR #14) found it and confirmed it fails the same way on a clean origin/jk worktree, so it was already broken before that change.

Reproduce: `pnpm --dir apps/desktop run test:core:notifications -g "logs an attention-needed notification and blue dot for a focused different session"`.

Find out whether the test or the sidebar indicator logic is wrong, and fix whichever it is.
<!-- SECTION:DESCRIPTION:END -->
