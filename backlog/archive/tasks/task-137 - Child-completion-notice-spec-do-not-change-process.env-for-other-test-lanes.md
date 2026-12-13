---
id: TASK-137
title: 'Child completion notice spec: do not change process.env for other test lanes'
status: To Do
assignee: []
created_date: '2026-12-06T19:30:30Z'
updated_date: '2026-12-13T17:29:30Z'
labels:
  - tests
  - desktop
dependencies: []
priority: low
type: chore
ordinal: 137000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #21 (child-completion-notice). apps/desktop/tests/core/child-completion-notice.spec.ts sets PI_APP_TEST_LANE, PI_APP_REAL_AUTH and PI_APP_TEST_MODE with `??=` at module level, because its package script runs without cross-env (cross-env strips the apostrophe in one --grep name). In an unfiltered run spanning lanes (test:e2e:runner with no path, or playwright on all of tests/), later live specs in the same worker get PI_APP_TEST_LANE=core (prepareAgentDir then refuses realAuthSourceDir) and native specs get PI_APP_TEST_MODE=background. Lane scripts are unaffected. Options: rename the scenario to drop the apostrophe and restore the usual cross-env script shape, or scope the env to the spec.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Running the child-completion-notice core spec leaves process.env of the Playwright worker unchanged for specs loaded after it
- [ ] #2 The test:core:child-completion-notice script still selects every scenario's --grep name
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:29:30Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
