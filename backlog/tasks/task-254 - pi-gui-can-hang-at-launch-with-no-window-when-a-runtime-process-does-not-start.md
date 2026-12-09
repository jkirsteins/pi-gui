---
id: TASK-254
title: pi-gui can hang at launch with no window when a runtime process does not start
status: Done
assignee: []
created_date: '2026-12-08T18:58:41Z'
updated_date: '2026-12-09T09:18:35Z'
labels:
  - desktop
  - runtime
  - ux
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/49
  - apps/desktop/electron/main.ts
  - apps/desktop/electron/application/app-store.ts
priority: high
type: bug
ordinal: 263000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's base requirement is that the UI is always responsive, and waits are shown, never silent. Found by the TASK-147 implementer (PR #49) while chasing a full-suite failure: on the TASK-147 branch, about 3 in 600 test launches hung. Failing tests varied (unread-state twice, question-cards twice, task-kind-chip once). Each hung app had no window, no runtime or MCP hub utility process, no renderer, an idle main process at 0% CPU, and after will-quit it did not exit. The same file order passed on jk (590 passed). It was not seen in the last full run at c3893c25 (662 passed).

Unconfirmed hypothesis: with TASK-147, the window opens only after store.initialize(), which waits for the workspace runtime process. If a utility process never starts (or never answers), the app shows nothing and cannot quit. Before TASK-147 the driver ran in main, so this wait did not exist.

The window must never wait on a pi runtime process: it should open at once and show "Starting pi..." (or an error with a Retry) where runtime-backed content is not ready yet. Quit must work even when a runtime never started.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The app window appears even when the workspace runtime and every family runtime process are held from starting (for example with the test start gate), and shows that pi is starting where runtime-backed content is missing
- [ ] #2 A runtime process that never starts or never answers its first message is reported as failed after a bounded wait, with a visible Retry, instead of waiting forever
- [ ] #3 Quitting the app works while a runtime process has not started
- [ ] #4 A test that holds the workspace runtime from starting checks the visible window, the starting state, and quit
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-08: folded into TASK-147's simplified design (the window never waits for pi). Close this task when PR #49 merges with that scenario.

2026-12-09: closed by TASK-147 (PR #49, merge 9f78a651): the window opens at once, shows Starting pi... and quits before pi starts. The bounded wait with Retry is TASK-256.
<!-- SECTION:NOTES:END -->
