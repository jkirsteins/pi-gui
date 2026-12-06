---
id: TASK-149
title: Setup card stalls unattended threads in projects without OpenSpec
status: To Do
assignee: []
created_date: '2026-12-06T21:07:50Z'
labels:
  - lifecycle
  - plugin
dependencies: []
priority: high
type: bug
ordinal: 147000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR 29 (TASK-115, change lifecycle-setup-offer). The setup card is awaited in before_agent_start (plugins/lifecycle/extensions/lifecycle.ts, around lines 357-375). Threads nobody is watching, such as scheduled-task threads and agent-created child threads with a plain prompt (no role brief) in a task worktree of a project that has not answered the offer, stall until someone answers a card they may never see. Decide which threads may be asked (for example only interactive input), and test that unattended runs are not held.
<!-- SECTION:DESCRIPTION:END -->
