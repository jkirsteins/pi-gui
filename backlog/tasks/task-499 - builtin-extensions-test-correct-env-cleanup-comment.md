---
id: TASK-499
title: 'builtin-extensions test: correct env cleanup comment'
status: To Do
assignee: []
created_date: '2026-12-26T15:10:36Z'
labels:
  - tests
dependencies: []
priority: low
ordinal: 690000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the PR #269 review (TASK-473.21). packages/pi-sdk-driver/test/builtin-extensions.test.mts:14 clears PI_GUI_PROCESS_ROLE and PI_GUI_RUNTIME_CONFIG so the catalog store's runtime write guard does not refuse writes when the test runs from an agent thread. The store checks only PI_GUI_PROCESS_ROLE, so the comment should not imply both variables cause the refusal. Possibly centralise this env cleanup for all pi-sdk-driver tests that write catalogs. Related tasks: TASK-473.21.
<!-- SECTION:DESCRIPTION:END -->
