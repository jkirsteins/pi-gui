---
id: TASK-336
title: >-
  Show old [Monitor] thread titles as Merge in the sidebar tooltip and thread
  header
status: To Do
assignee: []
created_date: '2026-12-11T18:39:58Z'
updated_date: '2026-12-13T17:37:21Z'
labels: []
dependencies: []
references:
  - apps/desktop/src/features/threads/sidebar.tsx
  - apps/desktop/src/app/topbar.tsx
  - apps/desktop/src/features/threads/stage-title.ts
priority: low
type: enhancement
ordinal: 367000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow-up from PR #96 (OpenSpec change rename-monitor-label-to-merge). That PR renamed the visible label of the lifecycle stage with id `monitor` from "Monitor" to "Merge". The sidebar badge parser maps old saved `[Monitor] <task>` titles to a "Merge" badge and strips the tag from the row text.

Two places still read the raw title, so old threads still show `[Monitor] <task>` there:
- the sidebar row title tooltip: apps/desktop/src/features/threads/sidebar.tsx (around line 2062)
- the selected thread header: apps/desktop/src/app/topbar.tsx (around line 58)

The reviewer confirmed this with an Electron probe: a thread titled `[Monitor] Old watch` showed `Old watch` plus a visible Merge badge in the row, but `[Monitor] Old watch` in the tooltip and the header. New lead titles are `[Merge] <task>`, so only threads named before the rename are affected. Decide whether these readers should show the parsed title and stage, or map the legacy tag.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A thread titled [Monitor] <task> shows Merge, not Monitor, in the sidebar title tooltip
- [ ] #2 A thread titled [Monitor] <task> shows Merge, not Monitor, in the selected thread header
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:37:21Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
