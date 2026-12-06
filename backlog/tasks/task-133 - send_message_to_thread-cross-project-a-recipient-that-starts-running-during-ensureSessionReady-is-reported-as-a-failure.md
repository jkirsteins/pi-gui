---
id: TASK-133
title: >-
  send_message_to_thread cross-project: a recipient that starts running during
  ensureSessionReady is reported as a failure
status: To Do
assignee: []
created_date: '2026-12-06T18:58:16Z'
labels:
  - orchestration
dependencies: []
priority: medium
type: bug
ordinal: 133000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #22 (OpenSpec change send-message-returns-on-delivery).

apps/desktop/electron/orchestration/app-store-orchestration.ts (cross-project branch of sendMessageToThreadToolResult): deliverBackgroundInstruction awaits ensureSessionReady before it re-reads the recipient's status. If the recipient starts running in that window (for example, a second sender delivers to the same idle recipient first), the message is queued and the submission resolves. But the prompt is not in the transcript, so launchPromptDelivery rejects with "The thread prompt submission completed without starting a run or producing a response."

The sender is told the send failed although the message is queued, and may resend it. Before PR #22 this case returned "queued". The same-project path has no await before its running check, so it is not affected. Timing-dependent; no deterministic reproduction yet.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A cross-project send to a recipient that becomes running between the idle check and delivery returns status queued, not an error
- [ ] #2 A test reproduces the race deterministically and passes
<!-- AC:END -->
