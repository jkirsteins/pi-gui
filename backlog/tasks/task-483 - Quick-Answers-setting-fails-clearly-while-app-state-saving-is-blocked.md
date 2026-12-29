---
id: TASK-483
title: Quick Answers setting fails clearly while app-state saving is blocked
status: To Do
assignee: []
created_date: '2026-12-25T22:23:48Z'
labels:
  - desktop
  - persistence
  - settings
dependencies: []
priority: low
type: bug
ordinal: 664000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from TASK-391 (PR #255). The Quick Answers setting (apps/desktop/electron/application/app-store.ts, near the setter after setEnableTransparency) lives in ui-state.json but was not in the TASK-391 setter inventory. While app-state saving is blocked it still reports success and is lost on restart. Fix: route it through the shared saveSetting(restore) helper TASK-391 added, so it is refused with the shared error.

Related tasks: TASK-391
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 While app-state saving is blocked, changing Quick Answers is refused with the shared error and the old value stays
- [ ] #2 A test proves the refusal and that ui-state.json is unchanged
<!-- AC:END -->
