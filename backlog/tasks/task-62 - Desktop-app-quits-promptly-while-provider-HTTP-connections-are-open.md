---
id: TASK-62
title: Desktop app quits promptly while provider HTTP connections are open
status: To Do
assignee: []
created_date: '2026-12-06T10:41:19Z'
labels:
  - desktop
  - tests
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/4
  - apps/desktop/tests/core/auto-title-fallback.spec.ts
  - apps/desktop/tests/core/cross-project-thread-messages.spec.ts
priority: low
type: bug
ordinal: 61000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while verifying TASK-58 (PR #4). When a thread has talked to a model provider over a keep-alive HTTP connection that is still open, quitting the desktop app takes up to about 23 s, and sometimes more than the 30 s the test harness allows, so the harness kills it ("The app did not finish closing within 30 s ... The app is still running" after `[test quit] will-quit`).

Reproduced in apps/desktop/tests/core/auto-title-fallback.spec.ts with `harness.close()` called before the scripted OpenAI-compatible servers were closed: about 1 in 8 runs hit the 30 s kill, and passing runs took 9 to 22 s. Closing the servers first brings the quit down to 2-3 s, so that spec now closes the servers first as a workaround. apps/desktop/tests/core/cross-project-thread-messages.spec.ts closes the harness first and shows the same slow quits (4.5 to 23.6 s). This happens without TASK-58's title code path, so the change did not cause it.

Slow quits make the e2e lane slow and flaky, and a real user whose provider connection is open may see the same delay.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Quitting the app with an open keep-alive connection to a provider finishes within a few seconds
- [ ] #2 A desktop core test that closes the harness while its scripted provider server is still open passes repeatedly (e.g. --repeat-each 8) without hitting the 30 s quit timeout
- [ ] #3 The server-before-harness close-order workaround in auto-title-fallback.spec.ts is removed or kept with a stated reason
<!-- AC:END -->
