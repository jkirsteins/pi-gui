---
id: TASK-543
title: >-
  Linux AppImage build fails on GitHub's Ubuntu 26.04 (mksquashfs needs
  GLIBC_2.43)
status: To Do
assignee: []
created_date: '2026-12-29T11:56:27Z'
updated_date: '2026-12-29T12:32:41Z'
labels:
  - ci
  - linux
  - release
dependencies: []
priority: low
type: bug
ordinal: 759000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: found by TASK-473.29 (epic TASK-473), run https://github.com/jkirsteins/pi-gui/actions/runs/52506454569. The desktop-package-linux job in .github/workflows/ci.yml builds the shared client core and the app, then fails while making the AppImage: "mksquashfs process failed 1" with "libm.so.6: version 'GLIBC_2.43' not found". The AppImage tool brings its own copy of a system library that is too old for GitHub's Ubuntu 26.04 programs. The same error happened on 2026-12-22, before the client core existed. The workflow is turned off on this fork, so it blocks nothing today, but the later Linux checks (package contents, test install) have not run since.
Scope: make the Linux package build again (for example pin the job to an older Ubuntu runner or use a newer AppImage tool; neither is tested), then confirm the later Linux checks pass. Only needed if Linux packages are wanted.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The desktop-package-linux job builds the AppImage and its later checks pass on GitHub
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-29T12:32:41Z

---

Closed 2026-12-29: the user decided Linux and Windows support will be removed (TASK-544), so the Linux AppImage build will not be fixed.

---
<!-- COMMENTS:END -->
