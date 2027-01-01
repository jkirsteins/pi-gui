---
id: TASK-584.6
title: >-
  The remote threat model covers several hosts and clients, and its risks are
  mitigated
status: To Do
assignee: []
created_date: '2027-01-01T18:17:14Z'
updated_date: '2027-01-01T19:19:06Z'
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
Why: a prompt sent to an agent can run any command on its host, so every paired client is a way in. Epic TASK-584 adds ways in: a phone paired with several hosts, a desktop app that is a client of a server and holds a key to it, a server that holds GitHub access, executors that a host runs commands on, and CI runners on the user's own Mac. A cloud server is the least trusted machine in the setup. It must not become a way to run code on the laptop. docs/remote-threat-model.md covers one desktop and one phone, and TASK-563.7 adds one server host.

Proposal, not confirmed by the user (backlog doc-6, sections 3, 4 and 13): a pairing is a grant with a direction and a scope, refused unless granted. Grants do not chain: a host does not pass on the commands of its clients. But a break-in travels along grants: who controls a client controls the hosts that granted it, and through an agent there, what that host holds, including its keys for other hosts. So grants point from more trusted machines to less trusted ones. Registering an executor (TASK-584.7) is such a grant: the host can run code there. The cloud server should hold none over the user's laptop; a separate Mac or CI (TASK-584.5) does that work. The server's GitHub access is limited to the repositories it works on.

Do this task in steps, together with milestones 2, 3 and 4 of TASK-584, not at the end.

Read TASK-584 and doc-6 before starting.

Needs TASK-563.7 (the threat model for a server host).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 docs/remote-threat-model.md covers a server that was broken into and tries to reach the Mac or the phone, a stolen phone that is paired with several hosts, an executor that a host runs commands on, a CI runner on the user's own Mac, and the server's GitHub access
- [ ] #2 A host passes on no command of its clients to another host, and runs commands on another machine only where the user registered that machine for it
- [ ] #3 Revoking one client on one host, or removing one executor, cuts off only that one, at once
- [ ] #4 Each new risk has a mitigation or a documented residual risk, and focused tests cover each mitigation that lives in code
<!-- AC:END -->
