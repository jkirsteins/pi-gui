---
id: TASK-472
title: >-
  Lifecycle: automatic merge-approved marker can be saved without the message
  being delivered
status: To Do
assignee: []
created_date: '2026-12-24T09:36:27Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 636000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #237 (merge-approval-sticks). plugins/lifecycle/extensions/lifecycle.ts (~line 674) saves `autoMergeSent` before pi delivers the custom `merge-approved` message. Pi's AgentSession.sendCustomMessage defers turn-triggering sends made during `agent_settled` to an in-memory queue, so an abrupt process exit before the queue drains can leave the marker with no message in the transcript. On reopen the automatic merge message is then suppressed until the next not-ready settle. This only happens on interrupted delivery (force quit), not on a clean reopen.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a force quit between saving the marker and delivering the message, the lead still gets one automatic merge-approved message once the pull request is ready
<!-- AC:END -->
