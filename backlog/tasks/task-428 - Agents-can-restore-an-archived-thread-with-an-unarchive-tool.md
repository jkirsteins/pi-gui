---
id: TASK-428
title: Agents can restore an archived thread with an unarchive tool
status: To Do
assignee: []
created_date: '2026-12-16T16:53:31Z'
labels:
  - threads
  - agent-tools
dependencies: []
priority: medium
type: feature
ordinal: 533000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On 2026-12-16 the user archived the workflow thread "Implement epic TASK-360" by mistake and asked an agent to restore it. The agent found it, but could not restore it. archive_child_threads exists, but nothing undoes it. A message sent by an agent (send_message_to_thread) does not restore an archived thread either: only a message the user types in the composer does. So the user had to find the thread in the sidebar's archived list themselves. An agent that can archive or find threads should also be able to bring one back when the user asks.

Related tasks: TASK-203 (archived threads are never woken), TASK-87.2 (archiving stops a thread's run, queue and schedules).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An agent can restore an archived thread by its id, in the current project or another one
- [ ] #2 After a restore, the thread is back in the sidebar with its history, drafts and worktree as before, and a workflow it owns is no longer held
- [ ] #3 Restoring a thread that is not archived, or an unknown id, changes nothing and says why
- [ ] #4 The tool's result names the restored thread
- [ ] #5 An automated test covers a restore, a not-archived thread and an unknown id
<!-- AC:END -->
