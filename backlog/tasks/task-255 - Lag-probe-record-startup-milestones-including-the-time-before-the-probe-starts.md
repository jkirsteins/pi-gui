---
id: TASK-255
title: >-
  Lag probe: record startup milestones, including the time before the probe
  starts
status: Done
assignee: []
created_date: '2026-12-08T19:49:31Z'
updated_date: '2026-12-12T21:48:55Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/electron/main.ts
  - apps/desktop/electron/diagnostics/lag-probe.ts
  - apps/desktop/electron/diagnostics/lag-report.ts
parent_task_id: TASK-281
priority: medium
type: enhancement
ordinal: 264000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the lag probe from TASK-246 starts in `app.whenReady()` (apps/desktop/electron/main.ts:1019). Everything before that is invisible: Electron start, loading the main bundle and its imports, and module-level code in main.ts. In the user's first real session on 2026-12-08 (pid 52203), the process started at 20:47:21 and the probe's start record came at 20:47:24.9, about 3.5 s later. Nothing recorded that time. After the probe starts, stalls during startup are recorded as blocks (for example a 300 ms block about 4.9 s in, mostly untagged, with `state.refresh`). But no record says when startup finished, so the report cannot answer "how long until the window was usable" or compare it before and after TASK-147.

Direction: write the process start time in the start record (from `process.hrtime`/`performance.timeOrigin`, or the OS process start time), plus milestone records: app ready, store ready, window created, `ready-to-show`, first renderer paint, first state received and first transcript shown. The report gets a Startup section with each milestone's offset from process start. Also tag the synchronous startup steps between app ready and window show (store construction, catalog load, workspace sync) so the startup blocks are not mostly untagged.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The start record carries the time the process started, and the report shows the time from process start to app ready
- [ ] #2 The recording has milestone records for app ready, window shown, first renderer paint and first state received, each as an offset from process start
- [ ] #3 The report has a Startup section listing those milestones and the blocks that happened before the window was shown
- [ ] #4 A core test with a test hook that blocks during startup sees the block attributed to a named startup section
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-08: the user timed startup by hand at a couple of seconds from launch to a usable window, and expects it to be instant. Once this task gives startup numbers, file tasks for the largest startup steps.

2026-12-12: picked up as a Spec task in the TASK-281 epic workflow. OpenSpec change: lag-probe-startup-milestones.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #113: https://github.com/jkirsteins/pi-gui/pull/113
<!-- SECTION:FINAL_SUMMARY:END -->
