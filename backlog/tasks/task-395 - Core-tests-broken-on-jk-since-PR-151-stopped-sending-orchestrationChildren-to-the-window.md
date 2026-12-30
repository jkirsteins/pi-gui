---
id: TASK-395
title: >-
  Core tests broken on jk since PR #151 stopped sending orchestrationChildren to
  the window
status: Done
assignee: []
created_date: '2026-12-15T14:47:46Z'
updated_date: '2026-12-23T10:43:19Z'
labels:
  - bug
  - tests
dependencies: []
priority: medium
ordinal: 476000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Core e2e tests fail on plain jk, without any other change, because they read `state.orchestrationChildren` from the window state. PR #151 (renderer memory fix) stopped sending `orchestrationChildren` to the window; the replacement `childThreadLinks` carries id, title and child refs but no `.goal`. Found by the babysitter and implementer of PR #144 (start_thread tool); reproduced on clean jk builds (57c15140 and earlier).

Failing tests:

apps/desktop/tests/core/turn-gate.spec.ts:
1. "a busy machine pauses a scheduled run and a reviewer, then resumes them": reads `orchestrationChildren` and `.goal`.
2. "follow-ups held at the gate all arrive in order": same cause. After switching it to `childThreadLinks`, it still fails at "Burst six" (received undefined), also on a scratch checkout of plain jk.

apps/desktop/tests/core/child-completion-notice.spec.ts: 11 tests fail with "Expected a child thread" (they read `state.orchestrationChildren[0]`).

apps/desktop/tests/core/same-project-thread-messages.spec.ts: "a parent and its child message each other with the origin header" fails for the same reason.

PR #144 already switched the tests that are its scenario checks ("a child started over the limit...", "a child thread cannot call start_thread") to `childThreadLinks` in commit 1aefabf6.

Related tasks: TASK-394 (window state payload test: assert childThreadLinks still reach the window).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every core test named in the description passes on jk without weakening what it checks
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: fix-stale-child-record-tests. Scope widened to also cover two tests in apps/desktop/tests/core/ui-state-persistence.spec.ts ("drafts, settings and child changes survive a quit right after the change" and "children in an older ui-state file move into the child store"), which fail for the same reason.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PR #212 merged. Core tests now read child records and queued messages from main through test-mode hooks, since windows no longer get them. The same PR fixed the state-owner guard (worktree tracker), the stale question-card tests, a driver bug where Stop let older running updates arrive after idle, two stand-down test races, the lint out-of-memory crash and its 10 errors, and formatting (OpenSpec Markdown is now in .prettierignore). Follow-ups: TASK-457, TASK-458.
<!-- SECTION:FINAL_SUMMARY:END -->
