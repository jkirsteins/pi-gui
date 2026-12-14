---
id: TASK-386
title: Remove the unused expectMainPaneFits helper from queued-messages.spec.ts
status: To Do
assignee: []
created_date: '2026-12-14T22:45:58Z'
labels:
  - desktop
  - testing
dependencies: []
priority: low
type: chore
ordinal: 467000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found as a NOTE in the review of PR #142 (TASK-376, change transcript-only-thread-messages).

apps/desktop/tests/core/queued-messages.spec.ts:573: the only caller of expectMainPaneFits was deleted with the removed requirement "A long queued thread message stays inside the window". The unused helper still queries the queued thread-message markup that no longer exists.

To do: delete the helper, or reuse it if another test needs the pane-width check.

Related tasks: TASK-376.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 apps/desktop/tests/core/queued-messages.spec.ts has no unused expectMainPaneFits helper and no query for queued thread-message markup
<!-- AC:END -->
