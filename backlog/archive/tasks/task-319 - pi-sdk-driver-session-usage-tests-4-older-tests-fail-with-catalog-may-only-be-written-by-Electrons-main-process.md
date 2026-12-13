---
id: TASK-319
title: >-
  pi-sdk-driver session-usage tests: 4 older tests fail with "catalog may only
  be written by Electron's main process"
status: To Do
assignee: []
created_date: '2026-12-11T07:34:09Z'
updated_date: '2026-12-13T17:22:13Z'
labels:
  - tests
  - usage
dependencies: []
references:
  - packages/pi-sdk-driver/test/session-usage.test.mts
  - https://github.com/jkirsteins/pi-gui/pull/84
priority: medium
type: bug
ordinal: 341000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while building the OpenSpec change plan-limit-accuracy (TASK-118, PR #84 on base jk).

Running `pnpm build:shared && node --test packages/pi-sdk-driver/test/session-usage.test.mts` passes the plan-limit tests, but 4 older tests in the same file fail:
- "fresh session reports its context window"
- "completed turn reports..."
- "switching models..."
- "model without declared cache lifetime"

All fail with: "The catalog may only be written by Electron's main process, not inside a runtime process". PR #84 did not touch these tests or the code they cover, so they most likely fail on jk too (not yet confirmed). The PR branch has no CI checks reported, so CI does not catch this.

To do: confirm on jk, find which change added the catalog write guard, and make the tests run outside Electron (for example by injecting or stubbing the catalog) without weakening the guard.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:22:13Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-262, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
