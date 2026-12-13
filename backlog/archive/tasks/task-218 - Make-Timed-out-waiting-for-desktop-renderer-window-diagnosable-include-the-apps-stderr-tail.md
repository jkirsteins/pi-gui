---
id: TASK-218
title: >-
  Make "Timed out waiting for desktop renderer window" diagnosable: include the
  app's stderr tail
status: To Do
assignee: []
created_date: '2026-12-07T13:10:18Z'
updated_date: '2026-12-13T17:33:20Z'
labels:
  - desktop
  - testing
dependencies: []
references:
  - apps/desktop/tests/helpers/electron-app.ts
priority: low
type: chore
ordinal: 225000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found during TASK-204.2 (PR #47). Once, in a full core run, "open first folder shows progress and runs once" failed at launch with "Timed out waiting for desktop renderer window" (urls: <none>, about 31.5 s). Electron reported no window at all. It did not reproduce in 25 runs alone, 100 runs of the full file, or 30 runs at 3 workers. The cause is unknown because the error carries no app output. Make waitForDesktopRendererPage in apps/desktop/tests/helpers/electron-app.ts include the tail of the Electron process's stdout/stderr (and main-process console) in its timeout error, so the next occurrence shows why no window appeared.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When no renderer window appears in time, the error includes the last lines of the Electron app's stderr/stdout, covered by a test that forces a launch with no window
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:33:20Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
