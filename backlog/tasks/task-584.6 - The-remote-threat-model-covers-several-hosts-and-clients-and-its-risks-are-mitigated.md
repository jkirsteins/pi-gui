---
id: TASK-584.6
title: >-
  The remote threat model covers several hosts and clients, and its risks are
  mitigated
status: To Do
assignee: []
created_date: '2027-01-01T18:17:14Z'
updated_date: '2027-01-01T18:46:32Z'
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
Why: a prompt sent to an agent can run any command on its host, so every paired client is a way in. Epic TASK-584 adds ways in: a phone paired with several hosts, a desktop app that is a client of a server and holds a key to it, a server that holds GitHub access, and check requests from one host to another. A cloud server is the least trusted machine in the setup. It must not become a way to run code on the laptop. docs/remote-threat-model.md covers one desktop and one phone, and TASK-563.7 adds one server host.

Proposal, not confirmed by the user (backlog doc-6, sections 3, 4 and 13): a pairing is a grant with a direction and a scope, refused unless granted. Grants do not chain: a host does not pass on the commands of its clients. But a break-in travels along grants: who controls a client controls the hosts that granted it, and through an agent there, what that host holds, including its keys for other hosts. So grants point from more trusted machines to less trusted ones, and the cloud server holds none over the Mac except the check requests of TASK-584.5 that the user turned on. The server's GitHub access is limited to the repositories it works on.

Do this task together with the first subtask of TASK-584 that adds a way in, not at the end.

Read TASK-584 and doc-6 before starting.

Needs TASK-563.7 (the threat model for a server host).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 docs/remote-threat-model.md covers a server that was broken into and tries to reach the Mac or the phone, a stolen laptop that is a client of a server, a stolen phone that is paired with several hosts, a check request from one host to another, and the server's GitHub access
- [ ] #2 A host passes on no command of its clients to another host, and takes no command from another host except the check requests the user turned on
- [ ] #3 Revoking one client on one host cuts off only that client on that host, at once
- [ ] #4 Each new risk has a mitigation or a documented residual risk, and focused tests cover each mitigation that lives in code
<!-- AC:END -->
