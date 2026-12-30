---
id: TASK-473.15
title: >-
  pi-remote-core: decide how CoreFfi treats a valid socket event after malformed
  output
status: To Do
assignee: []
created_date: '2026-12-25T20:23:58Z'
labels:
  - remote
  - rust
  - review-note
dependencies: []
parent_task_id: TASK-473
priority: low
type: task
ordinal: 662000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #253 (TASK-382). crates/pi-remote-core/src/ffi.rs (~line 125) removes a socket stream when its output fails to decode, as the approved design says. The old crux Bridge let a later valid event resume the stream. The new table drops that event too. The Swift shell serializes typed events, so this is unlikely today. Decide whether to keep this behaviour and document it.

Related tasks: TASK-382.
<!-- SECTION:DESCRIPTION:END -->
