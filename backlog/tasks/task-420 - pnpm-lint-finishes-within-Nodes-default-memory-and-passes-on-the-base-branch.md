---
id: TASK-420
title: pnpm lint finishes within Node's default memory and passes on the base branch
status: To Do
assignee: []
created_date: '2026-12-16T10:26:36Z'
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
<!-- AC:END -->
