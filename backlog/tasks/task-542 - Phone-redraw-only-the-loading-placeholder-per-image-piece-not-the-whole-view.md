---
id: TASK-542
title: 'Phone: redraw only the loading placeholder per image piece, not the whole view'
status: To Do
assignee: []
created_date: '2026-12-29T11:05:45Z'
labels:
  - ios
dependencies: []
priority: low
type: enhancement
ordinal: 758000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
While an image loads, the phone core renders the whole view model for every socket event, including each intermediate image page of about 48 KB (`RemoteCore::update` in crates/pi-remote-core). With the full-screen viewer open it also rescans the transcript for the viewer list on every page. The phone-image-viewing design (PR #304) aimed for a per-placeholder redraw. It works today, but costs battery and smoothness on long threads and large downloads.

Bring it back when slowness or battery drain shows up while images load. Found as a review NOTE on PR #304.

Related tasks: TASK-360 (iOS companion app epic).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An intermediate image page updates the progress without a full view render or a viewer list rescan
<!-- AC:END -->
