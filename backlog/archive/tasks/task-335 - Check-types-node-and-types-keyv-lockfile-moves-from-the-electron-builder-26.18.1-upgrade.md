---
id: TASK-335
title: >-
  Check @types/node and @types/keyv lockfile moves from the electron-builder
  26.18.1 upgrade
status: To Do
assignee: []
created_date: '2026-12-11T16:33:43Z'
updated_date: '2026-12-13T17:37:14Z'
labels:
  - desktop
  - packaging
  - review-note
dependencies: []
priority: low
type: chore
ordinal: 365000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #68 (change `fix-packaged-runtime-dep-mismatches`, electron-builder 26.8.1 -> 26.18.1).

The `pnpm-lock.yaml` update is not confined to the electron-builder dependency graph. A parsed lockfile comparison found that the `video` package's Remotion/Webpack `jest-worker` path moved `@types/node` from 26.6.2 to 24.12.2. It also found a type-only change through Electron's `@types/keyv`. No desktop production dependency changed: the desktop production package set is 450 identical entries before and after.

Work: confirm these type-only moves cause no typecheck or build change in `video` or `apps/desktop`. If the downgrade of `@types/node` for `video` is unwanted, pin or override it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Typecheck of the video package and apps/desktop passes on the post-upgrade lockfile
- [ ] #2 The @types/node version used by video is intentional (pinned or documented)
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:37:14Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
