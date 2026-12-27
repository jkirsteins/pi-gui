---
id: TASK-473.33
title: >-
  Composer send test seeds a model the app no longer offers: 9 of 14 tests fail
  on jk
status: To Do
assignee: []
created_date: '2026-12-27T21:05:48Z'
labels:
  - desktop
  - testing
dependencies: []
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 729000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by the TASK-473.12 implementer (PR #287). apps/desktop/tests/core/composer-responsive-actions.spec.ts fails 9 of 14 tests locally on jk without any change. It seeds the models openai/gpt-5 and gpt-4o, but the thread comes up on openai:gpt-6.2-sol and shows "Selected model unavailable", so Send stays disabled. With only the seeded model changed to gpt-6.2-sol, all 14 pass. No CI workflow on jk runs this test, so nobody noticed. This test guards the composer send rules (pending send, rollback, errors) that TASK-473.7 and TASK-473.6 change, so it must work before them. Also check whether an agent's PI_MODEL / PI_PROVIDER environment leaks into the test app, as the implementer saw.
Scope: make the test's seeded model match one the app offers (or seed it so the test does not depend on the current model list), so all 14 tests pass on jk.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 composer-responsive-actions.spec.ts passes all 14 tests on jk
- [ ] #2 The test does not depend on agent PI_* environment variables
<!-- AC:END -->
