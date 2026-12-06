---
id: TASK-126
title: Archiving a thread also closes its open text prompts
status: To Do
assignee: []
created_date: '2026-12-06T18:50:48Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 126000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #19 (change offer-archive-on-done, TASK-70). archiveSession now calls cancelPendingDialogsForSession(ref, { questions: true }) for each archived thread (apps/desktop/electron/workspace/app-store-workspace.ts:341), which closes confirm/select cards. An input or editor prompt in a thread archived while it is not on screen stays pending. Close all pending dialogs of an archived thread.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After archiving a thread that has an open input or editor prompt, no dialog is left pending for it
<!-- AC:END -->
