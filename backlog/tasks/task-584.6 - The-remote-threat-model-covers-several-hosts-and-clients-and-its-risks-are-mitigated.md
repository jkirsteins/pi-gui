---
id: TASK-584.6
title: >-
  The remote threat model covers several hosts and clients, and its risks are
  mitigated
status: To Do
assignee: []
created_date: '2027-01-01T18:17:14Z'
labels:
  - security
  - remote
  - server
dependencies:
  - TASK-563.7
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
  - docs/remote-threat-model.md
parent_task_id: TASK-584
priority: medium
type: task
ordinal: 842000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: a prompt sent to an agent can run any command on its host, so every paired client is a way in. Epic TASK-584 adds ways in: a phone paired with several hosts, a desktop app that is a client of a server and holds a key to it, a start request for a cloud machine stored on a client, and check requests from one host to another. A cloud server is the least trusted machine in the setup. It must not become a way to run code on the laptop. docs/remote-threat-model.md covers one desktop and one phone, and TASK-563.7 adds one server host.

Proposal, not confirmed by the user (backlog doc-6, section 4, principle 3): trust flows one way. A person with a device commands hosts. A host takes no command from another host, except the check requests of TASK-584.5 that the user turned on.

Do this task together with the first subtask of TASK-584 that adds a way in, not at the end.

Read TASK-584 and doc-6 before starting.

Needs TASK-563.7 (the threat model for a server host).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 docs/remote-threat-model.md covers a server that was broken into and tries to reach the Mac or the phone, a stolen laptop that is a client of a server, a check request from one host to another, and a start request stored on a client
- [ ] #2 A host takes no command from another host, except the check requests the user turned on
- [ ] #3 Revoking one client on one host cuts off only that client, at once
- [ ] #4 Each new risk has a mitigation or a documented residual risk, and focused tests cover each mitigation that lives in code
<!-- AC:END -->
