---
id: TASK-563.13
title: The phone bridge runs on a Linux host
status: To Do
assignee: []
created_date: '2026-12-31T14:58:09Z'
labels:
  - server
  - remote
  - linux
dependencies:
  - TASK-563.12
documentation:
  - >-
    backlog/docs/doc-5 -
    Should-pi-gui-be-rewritten-in-Rust-Feasibility-report-TASK-442.1.md
  - backlog/docs/doc-4 - Rust-feasibility-study-evidence-TASK-442.1.md
  - docs/architecture.md
parent_task_id: TASK-563
priority: medium
ordinal: 813000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the phone reaches its host through the phone bridge (crates/pi-remote-node), which the host runs in its own process. The bridge is macOS-only today because epic TASK-360 limited its scope to macOS on 2026-12-13, not for a technical reason. The feasibility study (TASK-442.1) found that the bridge and protocol crates build on Linux and pass their 65 tests there (backlog doc-5, section 8.2). A Linux server needs the bridge (epic TASK-563, decision 2). The desktop app stays macOS-only (TASK-544).

The study's proposal, not binding: build the addon for Linux, drop the macOS check in apps/desktop/electron/remote/remote-bridge-owner.ts, and keep the bridge's keys in the secret store of TASK-563.12. The study builds this in parallel with the headless start (TASK-563.1), as step 3 of its path (doc-5, section 12).

Read the confirmed decisions in epic TASK-563 before starting.

Needs TASK-563.12: starting the bridge process and keeping its keys without Electron.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The phone bridge builds for Linux on x64 and arm64, and a host on Linux starts it
- [ ] #2 On a Linux host, the bridge connects to the relay, and a phone completes the handshake and exchanges messages with the host, proven by focused tests
- [ ] #3 On Linux, the bridge keeps its keys where only the user that runs the host can read them
- [ ] #4 The desktop app stays macOS-only, and the docs say that the phone bridge runs on Linux hosts
<!-- AC:END -->
