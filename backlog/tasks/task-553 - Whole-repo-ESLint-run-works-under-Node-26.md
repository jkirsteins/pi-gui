---
id: TASK-553
title: Whole-repo ESLint run works under Node 26
status: To Do
assignee: []
created_date: '2026-12-30T00:06:34Z'
labels:
  - repo-checks
  - tooling
dependencies: []
priority: low
type: bug
ordinal: 769000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found on 2026-12-30 by the implementer of TASK-399 (PR #313). Running ESLint over the whole repository (part of local `pnpm check`) crashes under Node 26 on macOS. Linting only the changed files works, and CI's `pnpm check` passes (CI uses another Node version). So anyone on Node 26 cannot run the full local check. Find the crash cause (ESLint or a plugin not supporting Node 26) and fix it, or pin a supported Node version for local checks.

Related tasks: TASK-268 (format:check green on jk).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The whole-repo ESLint step of pnpm check runs to completion under Node 26
<!-- AC:END -->
