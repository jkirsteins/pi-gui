---
id: TASK-111
title: Investigate core specs timing out on app close on macOS
status: To Do
assignee: []
created_date: '2026-12-06T17:33:15Z'
updated_date: '2026-12-13T17:43:58Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 111000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #16: locally on macOS, `launchDesktop(...).close()` in core specs (e.g. apps/desktop/tests/core/reopen-state.spec.ts) sometimes hits "The app did not finish closing within 30 s". Relaunch tests depend on the first run closing cleanly so catalogs.json is flushed before it is edited. Find out why close hangs.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:43:58Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-364 (desktop test suites pass reliably on jk), which now carries this task's text in its notes.

---
<!-- COMMENTS:END -->
