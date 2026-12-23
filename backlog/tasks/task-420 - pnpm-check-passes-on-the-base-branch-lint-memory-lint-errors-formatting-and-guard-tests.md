---
id: TASK-420
title: >-
  pnpm check passes on the base branch: lint memory, lint errors, formatting and
  guard tests
status: To Do
assignee: []
created_date: '2026-12-16T10:26:36Z'
updated_date: '2026-12-16T23:44:41Z'
labels:
  - tooling
  - lint
dependencies: []
priority: low
type: chore
ordinal: 511000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found by the TASK-360.16 implementer (relay App Attest, epic TASK-360) on 2026-12-16. On the base branch `jk`, `pnpm lint` (eslint) runs out of memory with Node's default heap on the developer's Mac. With a larger heap (`NODE_OPTIONS=--max-old-space-size=8192`) it finishes, but reports 10 errors in files that TASK-360.16 does not touch:
- apps/desktop/tests/unit/lag-workload.spec.ts
- apps/desktop/tests/unit/workflow-plan.spec.ts
- packages/pi-sdk-driver/test/sent-from-phone.test.mts (from TASK-360.5)

Earlier TASK-360 subtasks also reported that `pnpm lint` and `pnpm format:check` fail on `jk` in files they did not touch. A red lint run hides new lint errors in every pull request. The user chose to file this for later rather than fix it now.

Related tasks: TASK-360.5, TASK-360.16
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 pnpm lint completes on the base branch without raising Node's memory limit by hand, either by fixing the memory use or by setting the needed limit inside the lint script
- [ ] #2 pnpm lint reports no errors on the base branch, including the 10 errors in lag-workload.spec.ts, workflow-plan.spec.ts and sent-from-phone.test.mts
- [ ] #3 pnpm format:check passes on the base branch
- [ ] #4 The guard tests check-action-helper (use-session-composer.tsx), remote-protocol-types (quoted keys) and test-entrypoints (question-card-toggle.spec.ts) pass on the base branch
- [ ] #5 pnpm check as a whole passes on the base branch
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reported again by the TASK-360.10 implementer on 2026-12-17. `pnpm check` fails on `jk` only in files that TASK-360.10 does not touch: prettier on 18 files (archived OpenSpec specs and desktop tests); eslint no-unsafe-* and no-floating-promises in epic-workflow.spec.ts, lag-workload.spec.ts, workflow-plan.spec.ts and sent-from-phone.test.mts; eslint needs NODE_OPTIONS=--max-old-space-size=8192; and three guard tests fail: check-action-helper (use-session-composer.tsx), remote-protocol-types (quoted keys), and test-entrypoints (question-card-toggle.spec.ts). The guard tests were added to this task's criteria, because the user chose on 2026-12-16 to record base-branch check failures here for later.
<!-- SECTION:NOTES:END -->
