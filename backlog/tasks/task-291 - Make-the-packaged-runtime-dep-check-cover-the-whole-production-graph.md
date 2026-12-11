---
id: TASK-291
title: Make the packaged runtime dep check cover the whole production graph
status: To Do
assignee: []
created_date: '2026-12-10T05:53:15Z'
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
