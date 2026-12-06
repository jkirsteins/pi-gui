---
id: TASK-197
title: 'Workspace icons: plain project list coverage and stale design notes'
status: To Do
assignee: []
created_date: '2026-12-06T23:56:12Z'
labels:
  - workspace-icon
dependencies: []
priority: low
type: task
ordinal: 194000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the PR #31 review (workspace-auto-icon).
- The requirement "The folder row shows the project icon before its name" mentions the plain project list, but the icon is rendered only in WorkspaceFolderContent (sidebar.tsx:899) and no scenario covers the plain list. Decide whether the plain list should show it and add a scenario/test, or reword the spec.
- design.md says worktree records do not carry iconUrl, but app-store-utils.ts:135 copies the root's iconUrl onto worktree records (consistent with the contract comment). Fix the main spec/doc wording after archive.
- The "no image data" check in the model-pick scenario is asserted on the choose-layer request; the driver test workspace-icon-picker.test.mts:178 covers the actual prompt. Consider naming it in Verified-by.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The plain project list either shows the icon with a scenario test, or the spec no longer claims it
- [ ] #2 Docs describe iconUrl on worktree records as implemented
<!-- AC:END -->
