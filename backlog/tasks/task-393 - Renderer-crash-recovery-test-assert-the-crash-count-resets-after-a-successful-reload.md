---
id: TASK-393
title: >-
  Renderer crash recovery test: assert the crash count resets after a successful
  reload
status: To Do
assignee: []
created_date: '2026-12-15T11:43:56Z'
labels:
  - desktop
  - testing
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/151
  - apps/desktop/tests/core/renderer-crash-recovery.spec.ts
  - apps/desktop/electron/windows/renderer-crash-recovery.ts
priority: low
ordinal: 474000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: PR #151 (OpenSpec change fix-renderer-memory-growth) added automatic window reload after a renderer crash, with a guard of at most 3 reloads in 60 s before an error page. The spec requires the crash count to reset once the app is back after the error page's Reload button. The review of PR #151 (NOTE finding) found the check in apps/desktop/tests/core/renderer-crash-recovery.spec.ts ends when Thread A returns, so it cannot tell a cleared count from an old count carried into the next crash. This was outside that scenario's review bar, so it was not fixed there.

What: extend the crash recovery test (or add a scenario) so that after the error page's Reload restores the app, one more crash reloads the window automatically instead of showing the error page again. The check must fail if the count is not reset.

Related tasks: none. Source: PR #151 review.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test crashes the renderer again after the error page's Reload restored the app, and fails if the error page appears instead of an automatic reload
<!-- AC:END -->
