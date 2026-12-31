---
id: TASK-563.7
title: The remote threat model covers a server host, and its risks are mitigated
status: To Do
assignee: []
created_date: '2026-12-31T10:13:32Z'
updated_date: '2026-12-31T10:25:46Z'
labels:
  - server
  - security
  - remote
dependencies:
  - TASK-563.1
documentation:
  - docs/remote-threat-model.md
parent_task_id: TASK-563
priority: medium
type: task
ordinal: 799000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: a prompt sent to an agent can run any command on the machine. That is why phone access is off by default on the desktop (TASK-360, decision 3). On a server, phone access is the main way in. The machine may run at a cloud provider, other people may have accounts on it, and no logged-in user sees a keychain prompt. docs/remote-threat-model.md covers the relay operator, a network attacker, a stolen phone and a leaked pairing QR code, all for a desktop. It does not cover a server. Setup on the phone (TASK-563.9) also sends API keys and sign-in codes from the phone to the server.

Needs TASK-563.1: how the host stores its secrets and data on a server.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 docs/remote-threat-model.md covers a server host: the cloud provider, other users on the machine, secrets and data at rest, API keys and sign-in codes sent from the phone during setup, a stolen phone, a leaked pairing code, and an agent that misbehaves
- [ ] #2 Each new risk has a mitigation in the server or a documented residual risk
- [ ] #3 The relay still receives no plaintext from a server host
- [ ] #4 Focused tests cover each mitigation that lives in code
<!-- AC:END -->
