---
id: TASK-389
title: >-
  Fix the 8 ESLint errors that make pnpm check fail on jk (unresolved types in
  desktop e2e tests)
status: To Do
assignee: []
created_date: '2026-12-15T08:09:36Z'
updated_date: '2026-12-16T09:18:44Z'
labels:
  - desktop
  - ci
  - linting
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/149
  - apps/desktop/tests/core/epic-workflow.spec.ts
  - apps/desktop/tests/core/lag-workload.spec.ts
  - apps/desktop/tests/core/workflow-plan.spec.ts
priority: medium
type: bug
ordinal: 470000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: `pnpm check` stops at lint with 8 errors, so it cannot be green on jk. They were found while building PR #149 (TASK-244.3 / TASK-352, OpenSpec change workflow-board-side-panel). The reviewer confirmed that none of them is on a line that PR changed. It is a NOTE finding from that review.

Where:
- apps/desktop/tests/core/epic-workflow.spec.ts, the `JSON.parse` result typed as `any` (line 410 on the PR branch, line 384 at the merge base), in the "held design approvals" test area.
- apps/desktop/tests/core/lag-workload.spec.ts: unresolved-type errors of the same kind.
- apps/desktop/tests/core/workflow-plan.spec.ts: unresolved-type errors of the same kind.

Scope: fix only these lint errors, without weakening the lint rules. Also note: the workflow-board-side-panel tasks.md marks its baseline step complete, but `pnpm check` was not green.

Related tasks: TASK-268 (pnpm format:check green on jk), TASK-364 (desktop test suites pass reliably on jk).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm --filter @pi-gui/desktop lint (or the lint step of pnpm check) reports no errors in epic-workflow.spec.ts, lag-workload.spec.ts and workflow-plan.spec.ts
- [ ] #2 No lint rule is disabled or loosened to get there
<!-- AC:END -->
