---
id: TASK-288
title: >-
  Project actions: post-MVP extras (view types, progress bar, run view buttons,
  Run again, active-run badge, yarn/bun, subfolder scripts)
status: To Do
assignee: []
created_date: '2026-12-09T21:06:21Z'
updated_date: '2026-12-13T17:41:11Z'
labels:
  - desktop
  - ux
  - actions
dependencies:
  - TASK-283
references:
  - TASK-283
  - TASK-284
  - TASK-250
priority: low
type: enhancement
ordinal: 297000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Cut from TASK-283 (project actions) by the user on 2026-12-09 to keep it an MVP. Each item was in TASK-283's UX specification. Pick them up one at a time when needed.

1. Run view body picked by a view type stored on the run (TASK-283 acceptance criterion 8), so tailored views (test results, build steps, dev server status) can be added in one place. Add it with the first second view.
2. Progress bar in the run view header, estimated from the same script's last successful duration in the same checkout, capped at 95% until the run ends.
3. Run view header buttons: Open the first `http://localhost:<port>` / `http://127.0.0.1:<port>` address in the output, Copy output (without colour codes), Open folder, and a Jump to end button when scrolled up.
4. Run again from the run row and the run view.
5. Run button in the project header always visible while the project has active runs, with a spinner and the active-run count.
6. yarn and bun detection, and the npm/yarn `workspaces` field, for discovery and run commands.
7. Clicking a run's desktop notification selects the run.
8. Optional owning thread on the run record and the run owner in any folder (needed by TASK-284 and TASK-250; add it there).
9. Scripts of direct subfolders for a project with no workspaces, for example `~/Projects/prototypes`, where each `NN-name/` folder has its own package.json and lockfile. Skipped for now by the user because it complicates the mental model.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:41:11Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
