---
id: TASK-471
title: Deflake the shared Start thread e2e helper under CPU load
status: To Do
assignee: []
created_date: '2026-12-24T09:33:15Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 635000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The shared thread-start helper in apps/desktop/tests/helpers/electron-app.ts (around line 2188) fails on a busy machine with "The Start thread click did not register: the button never showed the start as pending" after a fixed 5 s timeout. Found during the merge-approval-sticks task (PR #237): merge-card.spec.ts passed 4/4 three times on an idle machine, but under CPU load (4 busy loops) 2 of 3 runs failed, each in a different test, always in this helper. This makes lifecycle gates fail at random in any task that runs desktop e2e checks.

Scope: make the helper robust under load (find why the pending state is missed or late, and fix that, not just raise the timeout blindly). Out of scope: changes to the tests that use it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 merge-card.spec.ts passes 3 of 3 runs while 4 CPU busy-loop processes run
- [ ] #2 The fix addresses why the Start thread pending state is missed, not only a longer timeout
<!-- AC:END -->
