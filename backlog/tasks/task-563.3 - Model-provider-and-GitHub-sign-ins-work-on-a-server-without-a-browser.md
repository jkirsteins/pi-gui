---
id: TASK-563.3
title: Model provider and GitHub sign-ins work on a server without a browser
status: To Do
assignee: []
created_date: '2026-12-31T10:13:13Z'
labels:
  - server
  - providers
dependencies:
  - TASK-563.1
parent_task_id: TASK-563
priority: medium
type: feature
ordinal: 795000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: threads need the user's model sign-ins, and lifecycle tasks need GitHub access to push branches, open pull requests, read CI checks and merge. On the desktop, sign-in flows open a browser on the Mac. A server has no browser and no screen.

Epic TASK-470 moves model choice to pi's built-in providers, with plan sign-ins (Claude Pro/Max, ChatGPT Plus/Pro) and API keys, and retires the bundled Claude bridge. The server offers the same sign-ins the desktop offers when this task runs.

Proposal in epic TASK-563: sign-in happens in a terminal on the server, for example over SSH. Signing in from the phone is fine too if the design shows it is simpler.

Needs TASK-563.1: the host must run on the server.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On a server with no browser, the user signs in with each model sign-in the desktop offers (plan sign-ins and API keys), and a thread on the server runs on each
- [ ] #2 The user can see which sign-ins the server holds, and sign out of each
- [ ] #3 Lifecycle tasks on the server push branches, open pull requests, read their CI checks and merge with the user's GitHub access
- [ ] #4 Sign-in secrets stay on the server, readable only by the user that runs the host
- [ ] #5 Focused tests cover each sign-in path that does not need a live provider, and the server docs describe every sign-in
<!-- AC:END -->
