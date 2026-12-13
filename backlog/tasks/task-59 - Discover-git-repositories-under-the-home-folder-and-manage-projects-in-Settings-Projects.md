---
id: TASK-59
title: >-
  Discover git repositories under the home folder and manage projects in
  Settings > Projects
status: To Do
assignee: []
created_date: '2026-12-06T09:58:10Z'
updated_date: '2026-12-13T17:44:54Z'
labels:
  - fork
  - ux
milestone: m-1
dependencies: []
priority: medium
type: feature
ordinal: 59000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Split out of TASK-54 (2026-12-06). TASK-54 now only adds "Add folder..." to the New thread project picker. This task adds automatic discovery on top of that picker.

Goal: a background, async scan finds git repositories at most two levels below the home folder (~/<repo> and ~/<dir>/<repo>, not ~/a/b/<repo>) and lists those that are not projects yet in a "Found on this Mac" group below the user's projects in the picker. Discovered repositories are suggestions only; never auto-add them. Choosing one adds it as a project (existing addWorkspacePath) and selects it.

Findings from a spike on 2026-12-05:
- The rule finds 29 repositories on the user's machine (26 under ~/Projects, 2 under ~/Documents including the Obsidian vault, 1 under ~/Desktop). A folder counts when it has a .git directory; a .git file is a linked worktree or submodule and should be skipped. Hidden folders and ~/Library should be skipped.
- Adding all of them as projects at startup is too heavy: about 16 seconds until the app is ready, a model list loaded per project, and an app state of about 10 MB sent to the window on every change. So scan results must stay out of the main app state (separate IPC request/event) and nothing is added until chosen.
- A packaged app that lists ~/Documents, ~/Desktop or ~/Downloads triggers a macOS permission prompt for each. Open decision: skip them by default (recommended), scan them, or make it a setting.

Open questions: how often to rescan (launch, on picker open, manual); whether roots and depth are a setting.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The project picker lists repositories found at ~/<repo> and ~/<dir>/<repo> that are not projects yet, in a separate group below projects
- [ ] #2 A repository three levels down is not listed
- [ ] #3 Linked worktrees, submodules, hidden folders and ~/Library are not listed
- [ ] #4 Choosing a discovered repository adds it as a project and selects it
- [ ] #5 The scan runs in the background and startup time and app state size do not grow with the number of discovered repositories
- [ ] #6 The decision on ~/Documents, ~/Desktop and ~/Downloads (macOS permission prompts) is made and implemented
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-60: Settings > Projects page to manage projects and discovered repositories
Split out of TASK-54 (2026-12-06). A Settings page for deliberate project management, reached from Settings and from a "Manage projects..." entry at the bottom of the New thread project picker (below the divider, next to "Add folder..." which TASK-54 adds).

Contents:
- "Projects": the registered projects, each with one-click Remove. Removing hides the project and its threads from pi-gui but deletes no files (the existing removeWorkspace). Use an Undo notice instead of the confirmation dialog the sidebar uses today.
- "Found repositories": repositories from the TASK-59 scan that are not projects yet, each with one-click Add.
- "Add folder..." for repositories outside the scanned paths (existing pickWorkspace).
- A small, non-intrusive "Scanning..." indicator while the background scan runs, and a Rescan button.

UX notes from the discussion: management/action entries belong at the bottom of the picker below a divider, not at the top; the picker should stay the fast path and Settings the deliberate one.

Acceptance criteria of TASK-60:
- [ ] #1 Settings has a Projects section listing registered projects and found repositories
- [ ] #2 A project can be removed with one click and the removal can be undone; no files are deleted
- [ ] #3 A found repository can be added with one click
- [ ] #4 Add folder... adds a project from any path
- [ ] #5 A small indicator shows while the background scan is running, and Rescan starts a new scan
- [ ] #6 The New thread project picker has a Manage projects... entry that opens this section
<!-- SECTION:NOTES:END -->
