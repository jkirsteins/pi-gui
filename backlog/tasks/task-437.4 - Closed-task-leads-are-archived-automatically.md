---
id: TASK-437.4
title: Closed task leads are archived automatically
status: Done
assignee: []
created_date: '2026-12-17T10:47:09Z'
updated_date: '2026-12-27T05:21:20Z'
labels: []
dependencies: []
parent_task_id: TASK-437
type: enhancement
ordinal: 565000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A task lead that ends as Closed stays visible in the sidebar (example seen 2026-12-17: epic subtask lead "Fast iOS test runs" with a Closed badge). Today: the epic workflow runner archives merged/completed subtask leads but its spec says "Closed or failed leads SHALL NOT be archived" (openspec/specs/epic-workflow/spec.md, requirement "Finished leads are archived with their workers"); a self-run lead is archived only on "Done and archive". Workers are already archived on Done (task-stages). Goal: a Closed lead is archived automatically too. Open design question: once a Closed subtask lead is archived, where the epic workflow still shows the failed subtask and lets the user count it as done, drop it or retry it (update_epic_plan). Kept out of change only-needed-workers-visible (TASK-437.1-437.3) by user choice. Part of epic TASK-437.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An epic subtask lead that ends Closed is archived with its workers
- [ ] #2 The failed subtask stays visible and actionable in the epic workflow after its lead is archived
- [ ] #3 A self-run task that ends Closed is archived per the agreed rule
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: auto-archive-finished-sub-threads. Scope agreed with user 2026-12-26: epic subtask leads of any outcome archived with their whole tree; helpers archived once their report reaches the parent (in any thread, covers TASK-437.1); role workers stay until task end; epic lead's archive_child_threads reaches its whole sub tree incl. subtask leads. Self-run Closed tasks (AC #3) left out.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #272: https://github.com/jkirsteins/pi-gui/pull/272
<!-- SECTION:FINAL_SUMMARY:END -->
