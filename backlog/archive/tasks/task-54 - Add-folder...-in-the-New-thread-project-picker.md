---
id: TASK-54
title: Add folder... in the New thread project picker
status: Done
assignee: []
created_date: '2026-12-05T20:03:02Z'
updated_date: '2026-12-06T11:35:52Z'
labels:
  - fork
  - ux
milestone: m-1
dependencies: []
priority: high
ordinal: 54000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Rescoped on 2026-12-06. Automatic discovery of repositories moved to TASK-59 and a Settings > Projects management page to TASK-60.

Today a project appears only after it was added with the folder button next to Threads in the sidebar or File > Open Folder; the New thread screen's project picker (a native select) offers no way to add one.

Scope:
- Replace the native select on the New thread screen with a small custom dropdown menu: the user's projects, a divider, then "Add folder...". Avoid an action option inside a native select: on Windows and Linux arrowing through a closed select fires a change per key press and could open the folder dialog by accident. Existing custom menus (e.g. open-in-editor-button.tsx) are the pattern to follow.
- "Add folder..." uses the existing pickWorkspace flow: the folder dialog, then the folder is saved as a project and selected on the New thread screen. Projects persist across restarts.
- The empty "Open a folder to begin" screen (no projects yet) gets the same "Add folder..." button.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The New thread project picker lists the user's projects and selecting one selects that project
- [x] #2 The picker has an Add folder... entry below a divider; choosing a folder adds it as a project and selects it in the picker
- [x] #3 Cancelling the folder dialog leaves the selected project unchanged
- [x] #4 The picker is keyboard operable and moving through entries never opens the folder dialog by itself
- [x] #5 The Open a folder to begin screen has an Add folder... button that adds and selects the chosen folder
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Discussion 2026-12-06: user chose to keep auto-scanning (and the macOS permission question) on the backlog and only allow adding directly from the picker in this task. Follow-ups: TASK-59 (discovery), TASK-60 (Settings > Projects, incl. one-click remove with Undo).

OpenSpec change: new-thread-picker-add-folder
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #3 (merge commit 3c5f0498 on jk). The New thread project picker is now a keyboard-operable menu: projects with the current one checked, a divider, and "Add folder..." (existing pickWorkspace flow; existing paths are reused, cancel changes nothing). The no-projects New thread screen has the same button. OpenSpec change archived as 2026-12-06-new-thread-picker-add-folder; main spec openspec/specs/new-thread-project-picker/spec.md (10 scenarios). Follow-ups: TASK-59, TASK-60, TASK-68, TASK-73.
<!-- SECTION:FINAL_SUMMARY:END -->
