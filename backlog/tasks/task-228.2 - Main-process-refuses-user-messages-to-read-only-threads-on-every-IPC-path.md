---
id: TASK-228.2
title: Main process refuses user messages to read-only threads on every IPC path
status: To Do
assignee: []
created_date: '2026-12-17T16:02:04Z'
labels:
  - lifecycle
  - desktop
dependencies: []
parent_task_id: TASK-228
priority: medium
type: enhancement
ordinal: 575000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: TASK-228's first slice makes task workers read-only in the composer only. Other paths (queue edits, steer, slash commands, drag-drop attachments, the remote API) can still deliver a user message to a worker and bypass the lead.

What: the main process refuses every user message to a read-only thread (a task's worker or helper, and a workflow subtask lead or its workers), whatever IPC path it comes through. Agent-to-agent messages (send_message_to_thread), workflow runner messages and merge-approved notices are still delivered.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The main process refuses a user message to a read-only thread through every IPC path: send, queue edit, steer, slash command, attachment drop and the remote API
- [ ] #2 Agent messages, workflow runner messages and merge-approved notices to a read-only thread are still delivered
- [ ] #3 A refused send shows the user an error that names the entry point to use instead
<!-- AC:END -->
