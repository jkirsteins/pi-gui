---
id: TASK-165
title: 'standDownTask: refresh state even when archiving the workers fails'
status: To Do
assignee: []
created_date: '2026-12-06T22:04:23Z'
updated_date: '2026-12-13T17:30:51Z'
labels:
  - lifecycle
  - review-note
dependencies: []
references:
  - apps/desktop/electron/application/app-store.ts
  - apps/desktop/electron/workspace/app-store-workspace.ts
priority: low
type: bug
ordinal: 163000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #35 (change worker-role-and-archive-at-done). In apps/desktop/electron/application/app-store.ts:1386, standDownTask calls archiveDescendants(lead) and then refreshState. If archiveDescendants throws part-way, refreshState is skipped, so the renderer can show stale state (threads stopped or archived on disk but still listed as open) until the next refresh. Consider wrapping the archive in try/finally so the state is always refreshed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When archiving a task's workers at Done fails part-way, the app state is still refreshed and the error is logged
- [ ] #2 A test makes archiveDescendants throw and asserts refreshState still runs
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:30:51Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
