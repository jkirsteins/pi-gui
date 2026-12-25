---
id: TASK-473.14
title: 'pi-remote-core: document effect ID reuse after u32 wrap in CoreFfi'
status: To Do
assignee: []
created_date: '2026-12-25T20:23:46Z'
labels:
  - remote
  - rust
  - review-note
dependencies: []
parent_task_id: TASK-473
priority: low
type: docs
ordinal: 661000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #253 (TASK-382, change end-socket-stream-after-closed). design.md:67 says old effect IDs are never reused, but the u32 counter in CoreFfi wraps and skips only outstanding IDs (same as the old crux Bridge allocator). Fix the wording, or decide whether reuse after wrap matters.

Related tasks: TASK-382.
<!-- SECTION:DESCRIPTION:END -->
