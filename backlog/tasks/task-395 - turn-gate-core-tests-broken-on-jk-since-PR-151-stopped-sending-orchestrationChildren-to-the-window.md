---
id: TASK-395
title: >-
  turn-gate core tests broken on jk since PR #151 stopped sending
  orchestrationChildren to the window
status: To Do
assignee: []
created_date: '2026-12-15T14:47:46Z'
labels:
  - bug
  - tests
dependencies: []
priority: medium
ordinal: 476000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Two core e2e tests in apps/desktop/tests/core/turn-gate.spec.ts fail on plain jk, without any other change. The PR babysitter of PR #144 (start_thread tool) found them while merging jk into that branch.

1. "a busy machine pauses a scheduled run and a reviewer, then resumes them": it reads `orchestrationChildren` from the window state and its `.goal`. PR #151 (renderer memory fix) stopped sending `orchestrationChildren` to the window; the replacement `childThreadLinks` has no `.goal`.
2. "follow-ups held at the gate all arrive in order": same cause. After switching it to `childThreadLinks`, it still fails at "Burst six" (received undefined). Reproduced twice in a scratch checkout of plain jk, so not caused by PR #144.

PR #144 already switched the tests that are scenario checks ("a child started over the limit...", "a child thread cannot call start_thread") to `childThreadLinks` in commit 1aefabf6.

Related tasks: TASK-394 (window state payload test: assert childThreadLinks still reach the window).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Both named turn-gate.spec.ts tests pass on jk without weakening what they check
<!-- AC:END -->
