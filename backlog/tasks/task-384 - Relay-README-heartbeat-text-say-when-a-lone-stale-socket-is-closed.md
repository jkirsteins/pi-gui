---
id: TASK-384
title: 'Relay README heartbeat text: say when a lone stale socket is closed'
status: To Do
assignee: []
created_date: '2026-12-14T22:42:52Z'
labels:
  - remote
  - relay
dependencies: []
priority: low
type: docs
ordinal: 465000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #138 (TASK-360.3, relay Worker). apps/relay/README.md says a socket is closed after 15 s without a ping. But the relay schedules heartbeat checks (an alarm every 10 s) only while both the desktop and the phone are present (design Decision 5, apps/relay/src/worker.ts). A lone stale socket is only swept when a later connection arrives, not on a timer. The text also leaves out the 10 s check interval for paired sockets. Reword the heartbeat section so client authors (TASK-360.4 desktop bridge, TASK-360.7 phone core) know the real behaviour.

Related tasks: TASK-360.3, TASK-360.4, TASK-360.7
<!-- SECTION:DESCRIPTION:END -->
