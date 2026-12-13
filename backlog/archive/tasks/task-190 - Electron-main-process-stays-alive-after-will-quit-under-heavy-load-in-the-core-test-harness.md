---
id: TASK-190
title: >-
  Electron main process stays alive after will-quit under heavy load in the core
  test harness
status: To Do
assignee: []
created_date: '2026-12-06T23:47:26Z'
updated_date: '2026-12-13T17:44:05Z'
labels:
  - tests
  - desktop
dependencies: []
priority: medium
type: bug
ordinal: 187000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while building openspec change openai-reviewer-draft-until-reviewed (PR #40). When several Playwright core runs execute at once or the machine is heavily loaded (load average in the hundreds), a test body passes and then the app does not quit: "The app did not finish closing within 30 s of quitting, so it was killed" (harness close() in apps/desktop/tests/helpers/electron-app.ts). The app logs before-quit, window close and will-quit, then the Electron main process stays alive with no child processes, idle in its message loop. Normal quit takes 0.3-0.8 s (3.4 s under heavy CPU load), so it is a hang, not slowness.

Reproduced on a clean origin/jk checkout without the PR's changes: tests/core/model-change-keeps-draft.spec.ts hung 4 of 4 in a 4-parallel round and 9-10 of 10 in 10-parallel rounds; solo runs pass. It made the PR #40 gate fail once on tests/core/sidebar-model-mark.spec.ts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With 10 core spec runs started at once, every app quits within the harness's 30 s close limit
- [ ] #2 The fix addresses why the main process stays alive after will-quit; it does not raise the timeout or add retries
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:44:05Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
