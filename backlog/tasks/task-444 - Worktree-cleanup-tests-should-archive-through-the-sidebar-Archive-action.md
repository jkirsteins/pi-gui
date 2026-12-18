---
id: TASK-444
title: Worktree cleanup tests should archive through the sidebar Archive action
status: To Do
assignee: []
created_date: '2026-12-18T11:34:40Z'
labels: []
dependencies: []
priority: low
type: chore
ordinal: 589000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #198 (TASK-29, OpenSpec change track-and-clean-task-worktrees). The unsaved-work cleanup and epic cascade checks call window.piApp.archiveSession directly (apps/desktop/tests/core/worktree-cleanup.spec.ts:139,305 and apps/desktop/tests/core/epic-workflow.spec.ts:1470) instead of clicking the sidebar Archive action named in their scenarios. They exercise the real preload, main and git paths, but not the sidebar wiring. Change them to drive the sidebar action.

Related tasks: TASK-29
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The worktree-cleanup unsaved-work and epic cascade tests archive through the sidebar Archive UI and still pass
<!-- AC:END -->
