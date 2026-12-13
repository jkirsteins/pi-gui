---
id: TASK-220
title: 'Workspace icons: close the containment race when reading project icon files'
status: To Do
assignee: []
created_date: '2026-12-07T13:15:08Z'
updated_date: '2026-12-13T17:33:27Z'
labels:
  - desktop
  - security
  - workspace-icons
dependencies: []
references:
  - apps/desktop/electron/workspace/workspace-icons/contained-file.ts
  - apps/desktop/electron/workspace/workspace-icons/scan.ts
  - https://github.com/jkirsteins/pi-gui/pull/45
priority: low
type: bug
ordinal: 227000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review finding from PR #45 (change workspace-icon-detection-gaps), moved to the backlog by the user after the second fix round.

apps/desktop/electron/workspace/workspace-icons/contained-file.ts `readPinnedFile` opens one handle, then checks that realpath(path) is inside realpath(project) and that a path-based lstat of the resolved path has the same dev+ino as fstat of the handle. A parent folder can change between those steps: lstat does not follow a final symlink but does follow intermediate ones. The inode match proves which file was opened, not that it was inside the project at open time. So a process that controls the project folder and wins a very small race could make the app read an image file outside the project. The result is only stored as a 128px icon and shown at 16px or 48px.

Fully closing it needs a walk that opens each path part relative to the previous handle without following symlinks (openat with O_NOFOLLOW per part). Node has no direct API for this. Options: a small native helper, platform APIs, or accepting the residual risk and documenting it. Also applies to the index.html reads in scan.ts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An icon file or index.html read for a project cannot return content from a file outside the project, even if folders on its path are swapped for symlinks while the read runs
- [ ] #2 A test swaps a parent folder for an outside symlink between the containment check and the identity check, and the read is rejected
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:33:27Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
