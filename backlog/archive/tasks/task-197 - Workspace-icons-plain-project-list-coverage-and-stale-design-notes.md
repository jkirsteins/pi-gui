---
id: TASK-197
title: 'Workspace icons: plain project list coverage and stale design notes'
status: To Do
assignee: []
created_date: '2026-12-06T23:56:12Z'
updated_date: '2026-12-13T17:32:53Z'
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Second-pass review notes (PR #31, 0e816da5): in workspace-icon-scan.spec.ts the zero-requests assertion (~line 247) cannot fail in its setup because the session refuses to send without an API key; the warning assertion on the next line is what catches regressions. Make the request assertion meaningful (e.g. give the counted fallback a fake key). Also, run alone the scenario command uses whatever packages/pi-sdk-driver/dist is on disk, so a stale dist tests old driver code; consider building the driver in the command or test setup.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:32:53Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
