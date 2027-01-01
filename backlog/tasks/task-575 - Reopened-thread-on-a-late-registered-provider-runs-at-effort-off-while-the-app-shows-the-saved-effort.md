---
id: TASK-575
title: >-
  Reopened thread on a late-registered provider runs at effort off while the app
  shows the saved effort
status: To Do
assignee: []
created_date: '2027-01-01T05:38:08Z'
labels:
  - pi-sdk-driver
dependencies: []
priority: medium
type: bug
ordinal: 820000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: when a thread is reopened and its model comes from a provider that an extension registers only in session_start, the model is restored but the live session runs at effort `off`. The session snapshot still says the saved effort (for example `high`), so the user cannot see it.

Found by the reviewer of pull request #341 (OpenSpec change helper-thread-model-effort). Its words: "Late-provider effort is fixed on creation, not on reopen. `node probe-effort-reopen.mjs head` and `node probe-effort-reopen.mjs base` both restored the saved model but gave the live session `off` while its snapshot still said `high`." So the bug is older than #341.

Where: packages/pi-sdk-driver/src/session-supervisor.ts. In #341 the saved model is applied again near `session.sessionManager.appendModelChange(saved.provider, saved.modelId)` (line 3583). #341 fixes the same fault in createSession by calling applySessionThinkingLevel after the late model is set.

How to reproduce: in a test, load a workspace extension that calls pi.registerProvider in session_start with one model that has reasoning: true. Create a session on it at effort `high`, add a message, close the session, open it again, and compare session.thinkingLevel with the snapshot's config. packages/pi-sdk-driver/test/late-provider-effort.test.mts (added by #341) is a pattern.

Proposal, not binding: restore the saved effort after the late model is set on reopen.

Out of scope: session creation, which #341 fixes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A reopened session on a model whose provider is registered in session_start runs at its saved effort, and the snapshot shows the same effort
<!-- AC:END -->
