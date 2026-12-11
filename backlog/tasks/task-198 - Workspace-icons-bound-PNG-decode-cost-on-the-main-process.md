---
id: TASK-198
title: 'Workspace icons: bound PNG decode cost on the main process'
status: Done
assignee: []
created_date: '2026-12-06T23:56:12Z'
updated_date: '2026-12-11T13:49:16Z'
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
- [x] #1 inflate output is bounded to the expected image size
- [x] #2 Normalizing a very large PNG does not block the main process for more than 100 ms
- [x] #3 Only one raster decode path remains, or the reason for two is documented
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-07: folded into OpenSpec change workspace-icon-detection-gaps (PR #45) by the user's decision. The change gains scenarios for bounded inflate and for normalization not blocking the main process for more than 100 ms.

2026-12-11 (task lead, epic TASK-281): checked on jk at 044a94b0. All three criteria were met by PR #45 (workspace-icon-detection-gaps, merged 2026-12-08); no new change needed. Plan of record: no code change, closed as completed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered by PR #45 (OpenSpec change workspace-icon-detection-gaps, archived 2026-12-08), no further change. #1: the hand-written PNG codec and every zlib inflate call are gone (spec grep `! grep -rnE "inflate(Raw)?(Sync)?\(|decodePng|fitWithin|encodePng" .../workspace-icons` passes on jk); Chromium decodes only what the header implies, and the header must say at most 1024x1024. #2: images whose PNG IHDR, JPEG SOF or ICO PNG entry says more than 1,048,576 pixels are rejected before any decode (unit test "large images are rejected before decoding", 8000x8000 and 16384x16384 bomb cases); spike measured nativeImage decode+resize at 17-29 ms for 1024 px. Per the user's rule, no test asserts a duration. #3: nativeImage (electron-raster.ts) is the only raster decoder (requirement "Raster icons have one decoder"); png.ts keeps only isPng and pngSize header reads.
<!-- SECTION:FINAL_SUMMARY:END -->
