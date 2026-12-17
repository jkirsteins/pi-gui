---
id: TASK-360.43
title: >-
  Fix the remote protocol README: upload_ack and upload_result are sent by the
  desktop
status: To Do
assignee: []
created_date: '2026-12-17T22:27:43Z'
labels:
  - remote
  - docs
dependencies: []
parent_task_id: TASK-360
priority: low
type: docs
ordinal: 583000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #192 (TASK-360.34, phone composer attachments). crates/pi-remote-protocol/README.md (around line 76) lists `upload_ack` and `upload_result` among the messages the phone sends, but they are replies from the desktop; the next sentence says so correctly. Fix the list so the wire direction is right.

Related tasks: TASK-360.34
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The README lists upload_ack and upload_result as desktop-to-phone messages
<!-- AC:END -->
