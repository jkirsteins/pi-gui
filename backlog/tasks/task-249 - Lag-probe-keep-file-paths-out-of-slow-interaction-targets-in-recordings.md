---
id: TASK-249
title: 'Lag probe: keep file paths out of slow-interaction targets in recordings'
status: Done
assignee: []
created_date: '2026-12-08T17:28:09Z'
updated_date: '2026-12-12T17:20:14Z'
labels:
  - desktop
  - performance
  - privacy
dependencies: []
references:
  - apps/desktop/electron/diagnostics/lag-probe-renderer-core.ts
  - https://github.com/jkirsteins/pi-gui/pull/56
parent_task_id: TASK-281
priority: low
type: enhancement
ordinal: 258000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the lag probe from TASK-246 (PR #56, change lag-probe) records each slow interaction with its target's `data-testid`. Some test ids contain project data, for example the repository-relative file path in `diff-panel-reviewed-${file.path}`. Users may share recordings and reports to diagnose lag, so these should not leak file names. Raised as a review NOTE on PR #56.

Direction: normalize targets before they are recorded. Keep a stable prefix (for example `diff-panel-reviewed`) and drop or hash the dynamic part. Alternatively, record a fixed list of known target kinds.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A slow interaction on an element whose data-testid contains a file path is recorded with a target that contains no part of the path
- [ ] #2 Targets of the known kinds (composer, sidebar, timeline and others already used) are recorded as before
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: lag-probe-safe-targets (Spec task, epic TASK-281 workflow).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #110: https://github.com/jkirsteins/pi-gui/pull/110
<!-- SECTION:FINAL_SUMMARY:END -->
