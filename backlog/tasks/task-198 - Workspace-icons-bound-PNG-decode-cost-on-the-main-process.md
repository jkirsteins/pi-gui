---
id: TASK-198
title: 'Workspace icons: bound PNG decode cost on the main process'
status: To Do
assignee: []
created_date: '2026-12-06T23:56:12Z'
updated_date: '2026-12-07T13:58:01Z'
labels:
  - workspace-icon
dependencies: []
parent_task_id: TASK-281
priority: medium
type: enhancement
ordinal: 195000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the PR #31 review (workspace-auto-icon). apps/desktop/electron/workspace/workspace-icons/png.ts is a hand-written PNG codec that runs synchronously on the Electron main process; an 8000x8000 249 KB PNG blocked the event loop ~1.9 s. inflateSync at png.ts:66 has no maxOutputLength, so a zlib bomb inflates fully before rejection. It also duplicates nativeImage (electron-raster.ts). Options: pass maxOutputLength, lower the pixel cap, move normalization to a worker, or drop the custom codec in favour of one path.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 inflate output is bounded to the expected image size
- [ ] #2 Normalizing a very large PNG does not block the main process for more than 100 ms
- [ ] #3 Only one raster decode path remains, or the reason for two is documented
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-07: folded into OpenSpec change workspace-icon-detection-gaps (PR #45) by the user's decision. The change gains scenarios for bounded inflate and for normalization not blocking the main process for more than 100 ms.
<!-- SECTION:NOTES:END -->
