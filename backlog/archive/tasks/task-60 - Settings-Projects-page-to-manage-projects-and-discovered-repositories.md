---
id: TASK-60
title: Settings > Projects page to manage projects and discovered repositories
status: To Do
assignee: []
created_date: '2026-12-06T09:58:17Z'
updated_date: '2026-12-13T17:16:36Z'
labels:
  - fork
  - ux
milestone: m-1
dependencies:
  - TASK-59
references:
  - >-
    backlog/tasks/task-347 -
    New-project-bootstrap-a-git-repo-with-best-practice-guardrails-driven-by-an-agent-that-interviews-the-user.md
priority: medium
type: feature
ordinal: 60000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Split out of TASK-54 (2026-12-06). A Settings page for deliberate project management, reached from Settings and from a "Manage projects..." entry at the bottom of the New thread project picker (below the divider, next to "Add folder..." which TASK-54 adds).

Contents:
- "Projects": the registered projects, each with one-click Remove. Removing hides the project and its threads from pi-gui but deletes no files (the existing removeWorkspace). Use an Undo notice instead of the confirmation dialog the sidebar uses today.
- "Found repositories": repositories from the TASK-59 scan that are not projects yet, each with one-click Add.
- "Add folder..." for repositories outside the scanned paths (existing pickWorkspace).
- A small, non-intrusive "Scanning..." indicator while the background scan runs, and a Rescan button.

UX notes from the discussion: management/action entries belong at the bottom of the picker below a divider, not at the top; the picker should stay the fast path and Settings the deliberate one.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Settings has a Projects section listing registered projects and found repositories
- [ ] #2 A project can be removed with one click and the removal can be undone; no files are deleted
- [ ] #3 A found repository can be added with one click
- [ ] #4 Add folder... adds a project from any path
- [ ] #5 A small indicator shows while the background scan is running, and Rescan starts a new scan
- [ ] #6 The New thread project picker has a Manage projects... entry that opens this section
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: TASK-347 (High) adds a New project action that creates and bootstraps a repo, with a remembered default base folder. If this Projects page is built, it is a natural place to show or change that default; keep the two consistent.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:16:36Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-59, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
