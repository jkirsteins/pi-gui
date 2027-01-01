---
id: TASK-563.12
title: >-
  Without Electron, the host starts its processes and keeps its secrets, on
  Linux and macOS
status: To Do
assignee: []
created_date: '2026-12-31T14:58:07Z'
updated_date: '2027-01-01T18:17:38Z'
labels:
  - server
  - architecture
dependencies:
  - TASK-563.10
documentation:
  - >-
    backlog/docs/doc-5 -
    Should-pi-gui-be-rewritten-in-Rust-Feasibility-report-TASK-442.1.md
  - backlog/docs/doc-4 - Rust-feasibility-study-evidence-TASK-442.1.md
  - docs/architecture.md
parent_task_id: TASK-563
priority: medium
ordinal: 812000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: a server has no Electron, so the host needs its own way to do what Electron does for it in the desktop app (epic TASK-563): start pi runtimes, the MCP process and the phone bridge as child processes; keep secrets such as phone keys and API keys; read image sizes; find its folders. On a server with no logged-in user there is no unlocked keychain.

What the feasibility study (TASK-442.1) found (backlog doc-4, the host section): plain Node child processes ran real pi runtimes, and the runtime entry already falls back to a Node parent port. The MCP process and the phone bridge were not started this way. The two secret stores already take a secret-store interface. The study proposes a file readable only by the service user (mode 0600 in a 0700 folder), optionally loaded from systemd credentials. How the server keeps secrets is a decision for the user.

This is step 2 of the study's path (backlog doc-5, section 12), in parallel with TASK-563.11.

Read the confirmed decisions in epic TASK-563 before starting.

Needs TASK-563.10.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Without Electron, on Linux and on macOS, the host starts and stops its pi runtimes and its MCP process, and on macOS also the phone bridge
- [ ] #2 Without Electron, the host keeps its secrets (phone keys, API keys) where only the user that runs it can read them, with no keychain prompt, in the way the user agreed to
- [ ] #3 Without Electron, the host finds its data folder, reads the image sizes it needs (attachments, phone uploads, project icons), and does not try to open a browser
- [ ] #4 Focused tests cover each of these on Linux and on macOS, and the docs say where the host keeps its data and its secrets
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2027-01-01, from the design discussion in backlog doc-6 (sections 7 and 10): TASK-584.4 proposes a server that moves to a larger or smaller machine with the same data disk. Not confirmed by the user. Secrets that are sealed to one machine would not survive that move. Weigh this when the user decides how the server keeps secrets.
<!-- SECTION:NOTES:END -->
