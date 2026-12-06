---
id: TASK-148
title: >-
  archive-finished-task e2e: two tests still see an archive card after it was
  answered
status: To Do
assignee: []
created_date: '2026-12-06T20:45:31Z'
labels:
  - lifecycle
  - test
dependencies: []
priority: medium
ordinal: 147000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: apps/desktop/tests/core/archive-finished-task.spec.ts tests 'keep open is remembered and the card is not shown again' and 'dismissing the archive card offers it again after the next reply' fail on jk (seen at a334588c and with TASK-146's change): the card count is 1 where 0 is expected. Likely cause, not yet confirmed: since the lifecycle became a pi-gui built-in, the test still loads plugins/lifecycle as a project extension too, so two copies each offer the card. Fix the test fixture (rely on the built-in, or seed disabledBuiltinExtensions) or guard against the plugin loading twice.
<!-- SECTION:DESCRIPTION:END -->
