---
id: TASK-271
title: >-
  A message from another agent to a crashed thread does not reopen it, so its
  events are lost
status: To Do
assignee: []
created_date: '2026-12-09T12:21:49Z'
labels:
  - desktop
  - runtime
dependencies: []
priority: medium
type: bug
ordinal: 280000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while fixing PR #61 (OpenSpec change `fix-reply-during-open-question`, review fix round 2). It predates that PR.

When a thread's runtime process is lost, `AppStore` (onProcessLost in `apps/desktop/electron/application/app-store.ts`) drops the thread's event subscription and adds it to `transcriptsToReload`. `loadedTranscriptKeys` keeps the thread. `ensureSessionReady` reopens the thread and subscribes again.

PR #61 makes the user's own composer send always call `ensureSessionReady`. A message from another agent (`send_message_to_thread` -> `submitComposerToSession` without `userSubmit`) only reaches `sendMessageToSession`, which calls `ensureSessionReady` only when the transcript is not loaded. After a crash the transcript is still loaded, so the thread is not reopened or watched again. The new process runs the turn, but main receives none of its events: no reply streams in, and a tool's question card never appears, so the turn can hang.

Fix idea: in `sendMessageToSession`, call `ensureSessionReady(sessionRef, { refreshCommands: false })` when the thread is not subscribed or is in `transcriptsToReload`, not only when its transcript is not loaded. Test: like the runtime-process.spec.ts test "the first message after a crash shows the tool's question", but deliver the message with `runOrchestrationRuntimeTool` / send_message_to_thread.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a thread's runtime process crashes, a send_message_to_thread message to it streams the reply into the thread
- [ ] #2 A tool question raised by that turn shows as a card
<!-- AC:END -->
