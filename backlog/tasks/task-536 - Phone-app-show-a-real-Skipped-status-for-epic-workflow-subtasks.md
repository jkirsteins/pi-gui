---
id: TASK-536
title: 'Phone app: show a real Skipped status for epic workflow subtasks'
status: To Do
assignee: []
created_date: '2026-12-29T04:47:48Z'
labels: []
dependencies: []
priority: low
type: enhancement
ordinal: 752000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Follow-up from TASK-535 (OpenSpec change epic-workflow-skipped-subtasks), which adds a Skipped status to epic workflow subtasks on the desktop board. A skipped subtask is one the workflow thread left out of this run on purpose, to pick up later. It is not done and not failed, and it no longer blocks its dependents.

Problem: installed phone apps cannot read a new status value in the board message, so the desktop sends a skipped subtask to the phone as "waiting" with the label "Skipped". On the phone the sidebar text includes "<n> skipped", but the board shows the waiting icon for it, has no skipped count, and does not mark a step with a skipped subtask as complete. A phone user cannot tell a skipped subtask from one that is still waiting.

A real fix needs a new protocol version for the board message (a skipped status), phone app support for it, and an app release. The desktop then sends the real status to phones that support it.

Related tasks: TASK-535.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The phone board shows a skipped subtask with its own skipped icon and text, not as waiting
- [ ] #2 The phone board summary counts skipped subtasks and marks a step complete when every subtask in it is merged or skipped
- [ ] #3 Phones on an older protocol still read the board message
<!-- AC:END -->
