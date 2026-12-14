---
id: TASK-281.6
title: >-
  Orchestration children show as queued after restart, so their supervision
  loops never stop
status: Done
assignee: []
created_date: '2026-12-10T10:26:17Z'
updated_date: '2026-12-13T21:57:24Z'
labels:
  - desktop
  - performance
  - orchestration
dependencies: []
references:
  - apps/desktop/electron/orchestration/app-store-orchestration.ts
  - TASK-279
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 314000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while designing TASK-279 (2026-12-10), on the user's real ui-state.json (read-only copy).

What happens: 260 of 270 persisted orchestration children have status `queued`. All 260 have worker_report evidence (they ran), and the catalog shows all 260 sessions idle (238 archived).

Cause: toOrchestrationStatus (apps/desktop/electron/orchestration/app-store-orchestration.ts, about lines 2676-2697) returns `queued` when hasStartedRun finds no worker reply in the loaded transcript. After a restart, child transcripts are not loaded (transcriptFor returns []), so every finished child projects as `queued`.

Effects:
- 222 supervision loops stay `monitoring` at a 60 s interval (iterationCount up to 5,332). Supervision ticks fire every few hundred ms on average, and each reconcile projects and structuredClones all children. This is main-process load in every session.
- list_threads reports finished children as "has not started its work".

Fix direction: derive status from durable data (evidence, catalog run state) when the transcript is not loaded, and stop supervision loops of finished or archived children.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a restart, a child that finished its work before the restart is not shown as queued, checked by an automated test
- [ ] #2 After a restart, no supervision loop keeps ticking for a child that is finished or archived, checked by an automated test
- [ ] #3 list_threads does not report a finished child as not started after a restart
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: fix-child-status-after-restart
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #125: https://github.com/jkirsteins/pi-gui/pull/125
<!-- SECTION:FINAL_SUMMARY:END -->
