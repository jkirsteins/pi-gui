---
id: TASK-150
title: >-
  lifecycle_setup commits in the primary checkout without confirmation when the
  thread has no UI
status: To Do
assignee: []
created_date: '2026-12-06T21:07:54Z'
updated_date: '2026-12-13T17:19:55Z'
labels:
  - lifecycle
  - plugin
dependencies: []
priority: medium
type: bug
ordinal: 148000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR 29 (TASK-115). lifecycle.ts around lines 596-608: when !ctx.hasUI, lifecycle_setup runs and commits in the user's primary checkout without any confirmation, although the lifecycle-setup spec says 'after the user confirms in a card' and prompts/no-lifecycle.md tells the agent 'It asks the user to confirm'. backlog_init has the same pattern, but here the commit lands in the primary checkout. Either refuse without a UI or align the spec and prompt.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:19:55Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-343, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
