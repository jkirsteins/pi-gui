---
id: TASK-54
title: >-
  Discover git repositories under the home folder for the New thread project
  list
status: To Do
assignee: []
created_date: '2026-12-05T20:03:02Z'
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
The user wants the project list on the New thread screen to offer their repositories without adding each one by hand. Rule given by the user: git repositories at most two levels below the home folder, so ~/<repo> and ~/Projects/<repo> are found but ~/a/b/<repo> is not.

Today a project appears only after it was added with the folder button next to Threads in the sidebar (or File > Open Folder).

Findings from a spike on 2026-12-05:
- The rule finds 29 repositories on this machine (26 under ~/Projects, 2 under ~/Documents including the Obsidian vault, 1 under ~/Desktop). A folder counts when it has a .git directory; a .git file is a linked worktree or submodule and should be skipped. Hidden folders and ~/Library should be skipped.
- Adding all of them as projects at startup works but is too heavy: about 16 seconds until the app is ready, a model list loaded for each of the 29 projects, and an app state of about 10 MB that is sent to the window on every change. Nothing is written into the repositories.
- So the design should be lazy: list discovered repositories in the project picker without adding them, and add one as a project only when it is chosen (the existing addWorkspacePath does the adding).
- A packaged app that lists ~/Documents, ~/Desktop or ~/Downloads triggers a macOS permission prompt for each. Decide whether to scan them by default.

Open questions: whether discovered repositories appear in a separate group below known projects; how often to rescan; whether the roots and depth are a setting.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The New thread project picker lists repositories found at ~/<repo> and ~/<dir>/<repo> that are not projects yet
- [ ] #2 A repository three levels down is not listed
- [ ] #3 Linked worktrees, submodules, hidden folders and ~/Library are not listed
- [ ] #4 Choosing a discovered repository adds it as a project and selects it
- [ ] #5 Startup time and app state size do not grow with the number of discovered repositories
<!-- AC:END -->
