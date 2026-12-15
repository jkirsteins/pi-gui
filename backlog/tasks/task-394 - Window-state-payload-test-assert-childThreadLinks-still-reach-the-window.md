---
id: TASK-394
title: 'Window state payload test: assert childThreadLinks still reach the window'
status: To Do
assignee: []
created_date: '2026-12-15T11:44:06Z'
labels:
  - desktop
  - testing
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/151
  - apps/desktop/tests/core/window-state-payload.spec.ts
  - apps/desktop/electron/windows/window-owner.ts
priority: low
ordinal: 475000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: PR #151 (OpenSpec change fix-renderer-memory-growth) strips orchestrationChildren from every state reply and push a window receives, because the renderer never reads them and they made each reply about 36 MB larger. The spec requires that childThreadLinks (which the sidebar uses for child thread activity) are still sent. The review of PR #151 (NOTE finding) found the check in apps/desktop/tests/core/window-state-payload.spec.ts asserts only that child records are absent, not that childThreadLinks are still present. This was outside that scenario's review bar, so it was not fixed there.

What: extend the payload test so it fails if a reply or push lacks the childThreadLinks the fixture's child records produce.

Related tasks: none. Source: PR #151 review.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The window state payload test fails if replies or pushes drop childThreadLinks while stripping orchestrationChildren
<!-- AC:END -->
