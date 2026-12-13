---
id: TASK-322
title: 'Desktop e2e: close scripted servers even when harness.close() rejects'
status: To Do
assignee: []
created_date: '2026-12-11T08:07:28Z'
updated_date: '2026-12-13T17:36:22Z'
labels:
  - desktop
  - tests
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/85
  - apps/desktop/tests/core/auto-title-fallback.spec.ts
  - apps/desktop/tests/core/app-quit.spec.ts
priority: low
type: chore
ordinal: 344000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #85 (TASK-62, change quit-promptly-with-open-connections). The close order is now app first, then the scripted provider servers. If `harness.close()` rejects, for example because the app is killed after the quit limit, the cleanup in apps/desktop/tests/core/auto-title-fallback.spec.ts (around line 99, `close` in `launchWithExtensionProvider`) and the fallback cleanup in apps/desktop/tests/core/app-quit.spec.ts (around line 66) skip the server closes. The servers then stay open until the worker exits. Put the server closes in a `finally`, so the app still closes first and the fixtures always close. The reviewer reasoned this from control flow and did not reproduce it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When harness.close() rejects in auto-title-fallback.spec.ts or app-quit.spec.ts, the scripted provider servers are still closed
- [ ] #2 The app is still closed before its servers
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:36:22Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
