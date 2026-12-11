---
id: TASK-308
title: set_stage silently ignores a blank summary update
status: To Do
assignee: []
created_date: '2026-12-10T13:18:49Z'
labels:
  - lifecycle
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/73
  - plugins/lifecycle/extensions/lifecycle.ts
priority: low
type: bug
ordinal: 327000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #73 (change `recap-merge-archive-cards`), closed by the user to ship.

`plugins/lifecycle/extensions/lifecycle.ts:1165` stores a summary only `if (summary)`. A call that passes `summary: "   "` where it is not required (for example a same-stage refresh at monitor) reports success but keeps the old recap. The spec (`task-recap`) says every supplied summary is stored trimmed.

Fix: make code and spec agree. Suggested: refuse a blank summary with a clear message, as entering monitor or done already does; omitting the field keeps the stored summary.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A blank summary passed to set_stage is either refused with a message or clears the recap, never reported as success while ignored
- [ ] #2 The task-recap spec and the code describe the same behaviour
- [ ] #3 A test covers the blank-summary refresh
<!-- AC:END -->
