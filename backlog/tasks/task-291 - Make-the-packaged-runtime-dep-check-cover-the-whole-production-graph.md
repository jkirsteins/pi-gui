---
id: TASK-291
title: Make the packaged runtime dep check cover the whole production graph
status: To Do
assignee: []
created_date: '2026-12-10T05:53:15Z'
updated_date: '2026-12-13T17:22:01Z'
labels:
  - desktop
  - packaging
dependencies: []
priority: medium
type: enhancement
ordinal: 300000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow-up from the change `fix-packaged-runtime-dep-mismatches` (task "Fix packaged runtime dep mismatches").

`apps/desktop/scripts/assert-packaged-runtime-deps.mjs` only walks the dependency graph starting from the pi packages. When electron-builder 26.8.1 dropped 19 nested versions, the check reported only 5 of them. Others went unnoticed, for example `ip-address` was missing from the packaged app entirely.

Work: extend the check to start from every production dependency of `apps/desktop/package.json` (or from the `pnpm list --prod` graph), so any required version that the packaged `app.asar` does not resolve correctly fails the check. Prove it catches a drop, for example by running it against a bundle built with electron-builder 26.8.1.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The check walks every production dependency of the desktop app, not only the pi packages
- [ ] #2 The check fails on a bundle that is missing a required nested version outside the pi packages (for example ip-address)
- [ ] #3 The check passes on a correctly packaged app on macOS, Linux and Windows dir builds
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-292: Drop desktop direct deps that only exist to force packaging inclusion
Follow-up from the change `fix-packaged-runtime-dep-mismatches` (task "Fix packaged runtime dep mismatches").

electron-builder 26.8.1's pnpm collector dropped nested dependency versions (it never searched `<root>/node_modules/<parent>/node_modules`). To work around that, `apps/desktop/package.json` gained several direct dependencies whose only purpose is to force a package into the app, and `apps/desktop/scripts/assert-packaged-runtime-deps.mjs` has a matching `requiredPackages` list.

That change upgrades electron-builder to 26.18.1, whose collector finds nested versions. Many of those forced direct deps may now be unnecessary. Some of them also pin older versions than the pi packages need, which is what made Node load the wrong copy.

Work: find each direct dep in `apps/desktop/package.json` that the app source does not import, remove it, repackage, and confirm `verify:packaged-runtime-deps` (macOS, linux, windows) and the packaged smoke test still pass. Trim `requiredPackages` to match.

Acceptance criteria of TASK-292:
- [ ] #1 Every direct dependency in apps/desktop/package.json is imported by app source or documented as needed at runtime
- [ ] #2 verify:packaged-runtime-deps passes on a freshly packaged macOS app
- [ ] #3 The packaged smoke test passes
<!-- SECTION:NOTES:END -->
