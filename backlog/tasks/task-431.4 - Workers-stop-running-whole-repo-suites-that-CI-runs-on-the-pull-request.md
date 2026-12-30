---
id: TASK-431.4
title: Workers stop running whole-repo suites that CI runs on the pull request
status: To Do
assignee: []
created_date: '2026-12-17T07:55:42Z'
updated_date: '2026-12-30T06:20:07Z'
labels:
  - lifecycle
  - ci
dependencies:
  - TASK-431.2
parent_task_id: TASK-431
priority: medium
type: enhancement
ordinal: 553000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: once CI runs on pull requests into jk, a local run of a suite that CI also runs is pure repeat. In TASK-360.9 the implementer spent about 540 s on pnpm check, the desktop unit suite and core e2e during build alone. CI's ci.yml runs pnpm check and the full desktop core suite (4 shards) on every pull request.

The user decided on 2026-12-16 to keep these suites local until CI actually runs. Today CI does not run: PR #171 reports no checks, and gh run list is empty. This task tightens TASK-431.2's "once per code version" rule after TASK-35 lands.

Coordinate with TASK-206, which lets a scenario name a CI check as its proof and has a later gate wait on that check. Checks that CI does not run (Rust, iOS: TASK-367) stay local.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The implementer and babysitter do not run locally a whole-repo suite that the project marks as run by CI on the pull request
- [ ] #2 A gate before merge fails while those CI checks have not passed on the pull request, and names the failing or missing check
- [ ] #3 Suites CI does not run stay local, once per code version
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-30 status check against origin/jk: now actionable for most suites. Fork CI (.github/workflows/fork-ci.yml) runs on every pull request into jk: pnpm check (format, lint, architecture, typecheck, test:baseline including the desktop unit suite), the lifecycle plugin tests, openspec validate, iOS lint, and since PR #303 a Rust check (pnpm check:rust). Still not in CI on PRs: the desktop core e2e shards (ci.yml, TASK-35) and iOS simulator UI tests (TASK-367). Dependency on TASK-35 removed: workers can stop running the suites Fork CI runs now, and keep running the rest locally.
<!-- SECTION:NOTES:END -->
