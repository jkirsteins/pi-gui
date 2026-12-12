---
id: TASK-204.9
title: >-
  Responsive UI closer: static check against bypassing the action helper,
  slow-main end-to-end test
status: Done
assignee: []
created_date: '2026-12-07T11:15:52Z'
updated_date: '2026-12-12T23:31:03Z'
labels:
  - desktop
  - renderer
  - testing
dependencies:
  - TASK-204.1
  - TASK-204.2
  - TASK-204.3
  - TASK-204.4
  - TASK-204.5
  - TASK-204.6
  - TASK-204.7
  - TASK-204.8
parent_task_id: TASK-281
priority: medium
type: task
ordinal: 210000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Closing subtask of TASK-204. Runs after all other TASK-204 subtasks.

- Add a static check (lint rule or unit test) that fails if renderer code calls main for a user action without the shared action helper (for example a raw updateSnapshot outside the helper), and that no ipcRenderer.sendSync exists.
- Add a core e2e test that runs with main slowed by the test hook (for example 2 s per IPC handler) and walks the main flows: send, stream, stop, thread switching, settings, drafts and restart. It asserts the UI reacts at once and shows pending states.
- Close TASK-204 when this lands, checking its acceptance criteria.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A check in pnpm check fails if a renderer action bypasses the shared action helper or if ipcRenderer.sendSync is used
- [ ] #2 A core e2e test with main slowed walks send, stream, stop, thread switching, settings, drafts and restart, and asserts instant reaction and pending states
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
From TASK-204.2 design: main failures can show both inline (new per-request actionError) and in the global lastError banner in the composer. Decide whether to merge or drop the duplicate banner here.

From TASK-204.6: composer actions now show their errors inline. A send failure that main reports also still shows in the composer-error-banner (lastError), so the same text appears twice. This task decides whether to merge or drop the banner. If it drops it, the 3 lookups in composer-draft-sync.spec.ts that now target the banner need to target the inline alert.

From TASK-204.8: these renderer actions call main directly and never used updateSnapshot, so 204.8 left them: the workflow board's "Approve N designs" button (features/workflows/workflow-board.tsx, respondToHostUiRequest; can reuse hostUiResponseKey), sidebar drag reorder, the tree and fork modals (own pending and error state), and OS calls (window maximize, open external, reveal in Finder). The static check here will flag them. Also: loginProvider is answered unscoped by main, so a login error main catches still shows only in the lastError banner.

OpenSpec change: responsive-ui-closer. Decisions (via workflow thread): migrate the 3 remaining bypasses (sidebar drag reorder, fork modal, workflow board Approve N designs) onto the action helper so the static check ships with no allowlist; delete updateSnapshot. Duplicate composer error: one owner per error - main tags lastError with the action/request it came from, the banner skips errors the helper owns; no text matching. TASK-204 is archived (read-only), so it is not edited here.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #112: https://github.com/jkirsteins/pi-gui/pull/112
<!-- SECTION:FINAL_SUMMARY:END -->
