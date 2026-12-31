---
id: TASK-571
title: Desktop e2e hang report keeps its process list on a Mac with many processes
status: To Do
assignee: []
created_date: '2026-12-31T22:19:57Z'
labels: []
dependencies: []
references:
  - apps/desktop/tests/helpers/electron-app.ts
  - TASK-466
  - https://github.com/jkirsteins/pi-gui/pull/339
priority: low
type: bug
ordinal: 815000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: when the app under test does not exit, the e2e close helper (apps/desktop/tests/helpers/electron-app.ts) lists the running processes to help find the cause. On a busy Mac that listing fails, so the report loses the process list when it is most needed.

Seen 2026-12-31 while checking PR #339: with about 8,000 processes the `ps` output was 2.4 MB, above Node's default child process maxBuffer of 1 MB.

Related: TASK-466 tracks the hang itself (Electron can take minutes to exit after will-quit on a heavily loaded machine). This task only repairs the report.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the process listing is larger than 1 MB, the hang report still contains the app's own processes
- [ ] #2 If the process listing fails for another reason, the report says so and still gives the original hang error
<!-- AC:END -->
