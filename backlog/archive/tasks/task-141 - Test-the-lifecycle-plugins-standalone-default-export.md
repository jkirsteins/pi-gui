---
id: TASK-141
title: Test the lifecycle plugin's standalone default export
status: To Do
assignee: []
created_date: '2026-12-06T19:34:29Z'
updated_date: '2026-12-13T17:29:50Z'
labels:
  - tests
  - lifecycle
dependencies: []
priority: low
type: chore
ordinal: 141000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #20 (bundle-lifecycle-plugin). No test covers the default export in plugins/lifecycle/extensions/lifecycle.ts:582, which resolves its asset root from import.meta.url when the plugin is installed as a standalone pi package. The reviewer checked by hand that it still registers ask_user, check_gate, set_stage and backlog_init. Add a test in plugins/lifecycle/test that loads the default exports (lifecycle and usage-warning) unbundled and checks they register those tools and handlers.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A plugin test loads the default export of extensions/lifecycle.ts with no root argument and asserts the four tools register
- [ ] #2 The test fails if the default export cannot find prompts/ or roles.json
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:29:50Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
