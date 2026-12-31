---
id: TASK-228.2
title: Main process refuses user messages to read-only threads on every IPC path
status: To Do
assignee: []
created_date: '2026-12-17T16:02:04Z'
updated_date: '2026-12-30T06:16:21Z'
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-30: Incident that this subtask also covers. On 2026-12-16 the user typed "retry reviewing" into a failed reviewer thread (Mermaid task, PR #161). The retry found 2 blocking findings, but the lead was never told: the app sends a worker-run-ended notice only for runs the parent started (expectChildNotice in apps/desktop/electron/orchestration/app-store-orchestration.ts, notice text "ended a run you started"). That rule is still unchanged on jk. The composer path is closed by the worker-pills change (PR #188), and the lead can switch a failing worker's model (TASK-409), so the user no longer needs to type into a worker. Any IPC path that still delivers a user message to a worker (queue edits, steer, slash commands, attachments) would start a run the lead never hears about. Refusing those paths closes this gap for good. Investigated in thread "this a bug? seems like the reviewer finished but the lead didn't start work".
<!-- SECTION:NOTES:END -->
