---
id: TASK-213
title: Align archive card text between task-archive spec and archive-offer.ts
status: To Do
assignee: []
created_date: '2026-12-07T12:38:57Z'
labels: []
dependencies: []
references:
  - openspec/specs/task-archive/spec.md
  - plugins/lifecycle/src/archive-offer.ts
priority: low
type: bug
ordinal: 221000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The task-archive spec (openspec/specs/task-archive/spec.md) says the archive card reads "Task done. Archive this thread and its worker threads?", but plugins/lifecycle/src/archive-offer.ts has ARCHIVE_QUESTION = "Task done. Archive this thread?". Decide which text is right and make the spec and code agree. Found while designing the task-ending-badges change; out of its scope.
<!-- SECTION:DESCRIPTION:END -->
