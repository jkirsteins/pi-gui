---
id: TASK-303
title: >-
  Child store: changes an older build makes after a downgrade are lost on the
  next upgrade
status: To Do
assignee: []
created_date: '2026-12-10T11:33:52Z'
updated_date: '2026-12-13T17:35:36Z'
labels:
  - desktop
  - persistence
dependencies: []
references:
  - docs/architecture.md
  - TASK-279
priority: low
type: bug
ordinal: 317000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #77 (TASK-279). TASK-279 moves orchestration children out of ui-state.json into <userData>/orchestration-children/. docs/architecture.md (about :54) says an older build reads the new ui-state.json and shows no children. But if the older build recovers the pre-migration `ui-state.json.bak` instead (the atomic writer falls back to .bak when the primary is missing or corrupt), it sees the old children and can update them. On the next upgrade, the approved merge rule lets the store win per child id, so those updates are dropped. Reasoned by the reviewer, not reproduced. This is a caveat to design D3, not a request to change the store-wins rule.

Direction: document the caveat in docs/architecture.md, or compare updatedAt when merging.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 docs/architecture.md names the downgrade via .bak case and what happens to child updates made by the older build
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:35:36Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
