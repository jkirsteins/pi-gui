---
id: TASK-248
title: 'Lag report: compare a before and an after report'
status: Done
assignee: []
created_date: '2026-12-08T17:28:09Z'
updated_date: '2026-12-12T22:11:09Z'
labels:
  - desktop
  - performance
dependencies:
  - TASK-246
references:
  - apps/desktop/electron/diagnostics/lag-report.ts
  - apps/desktop/scripts/lag-probe/workload-cli.ts
parent_task_id: TASK-281
priority: medium
type: enhancement
ordinal: 257000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: TASK-246 (PR #56, change lag-probe) adds a lag probe, a report command (`lag-report`) and a scripted workload (`perf:lag-workload`) that writes one report per label. Its purpose is to compare builds, first before and after TASK-147 (pi runtime out of Electron main). Today that comparison means reading two markdown reports side by side. The design left a compare command out of scope.

Direction: a command that takes two workload output folders (or two recordings) and prints, per section tag and per process, the change in count, total, p95 and max. It should also show the change in untagged time and slow interactions. It marks the comparison as unreliable when either side was noisy (busy machine).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A command takes two workload output folders and writes a markdown comparison with per-tag deltas for main and renderer
- [ ] #2 The comparison states when either side is marked noisy
- [ ] #3 A unit test checks the comparison against two fixture reports
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: lag-report-compare (epic workflow subtask of TASK-281).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #115: https://github.com/jkirsteins/pi-gui/pull/115
<!-- SECTION:FINAL_SUMMARY:END -->
