---
id: TASK-62
title: Desktop app quits promptly while provider HTTP connections are open
status: Done
assignee: []
created_date: '2026-12-06T10:41:19Z'
updated_date: '2026-12-11T22:41:38Z'
labels:
  - desktop
  - tests
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/4
  - apps/desktop/tests/core/auto-title-fallback.spec.ts
  - apps/desktop/tests/core/cross-project-thread-messages.spec.ts
parent_task_id: TASK-281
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Also seen without any provider connection, in apps/desktop/tests/core/sidebar-stage-badge.spec.ts (change fix-stage-badge-contrast, PR #5): 2 of 5 light-mode runs were killed at the 30 s quit limit. Logs reach `[test quit] before-quit` and `will-quit`, then the main process never exits, with only the GPU and NetworkService helpers left, no renderer and no child processes. The flush before quit had already finished. It mostly reproduced under heavy machine load (one burst of 20 parallel runs hung 19/20 at close), but later 20-parallel batches at even higher load passed 20/20, and sequential runs passed 10/10. Host: macOS 27 beta. So the hang may be a general Electron exit hang after will-quit, and the provider connection may not be the only trigger.

OpenSpec change: quit-promptly-with-open-connections (epic workflow subtask of TASK-281).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #85: https://github.com/jkirsteins/pi-gui/pull/85
<!-- SECTION:FINAL_SUMMARY:END -->
