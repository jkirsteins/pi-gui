---
id: TASK-292
title: Drop desktop direct deps that only exist to force packaging inclusion
status: To Do
assignee: []
created_date: '2026-12-10T05:53:15Z'
updated_date: '2026-12-13T17:22:04Z'
labels:
  - desktop
  - packaging
dependencies: []
priority: low
type: chore
ordinal: 301000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow-up from the change `fix-packaged-runtime-dep-mismatches` (task "Fix packaged runtime dep mismatches").

electron-builder 26.8.1's pnpm collector dropped nested dependency versions (it never searched `<root>/node_modules/<parent>/node_modules`). To work around that, `apps/desktop/package.json` gained several direct dependencies whose only purpose is to force a package into the app, and `apps/desktop/scripts/assert-packaged-runtime-deps.mjs` has a matching `requiredPackages` list.

That change upgrades electron-builder to 26.18.1, whose collector finds nested versions. Many of those forced direct deps may now be unnecessary. Some of them also pin older versions than the pi packages need, which is what made Node load the wrong copy.

Work: find each direct dep in `apps/desktop/package.json` that the app source does not import, remove it, repackage, and confirm `verify:packaged-runtime-deps` (macOS, linux, windows) and the packaged smoke test still pass. Trim `requiredPackages` to match.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every direct dependency in apps/desktop/package.json is imported by app source or documented as needed at runtime
- [ ] #2 verify:packaged-runtime-deps passes on a freshly packaged macOS app
- [ ] #3 The packaged smoke test passes
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:22:04Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-291, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
