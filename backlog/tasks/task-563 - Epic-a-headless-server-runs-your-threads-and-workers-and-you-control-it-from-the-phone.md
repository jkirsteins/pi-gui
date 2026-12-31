---
id: TASK-563
title: >-
  Epic: a headless server runs your threads and workers, and you control it from
  the phone
status: To Do
assignee: []
created_date: '2026-12-31T10:12:13Z'
labels:
  - server
  - remote
  - epic
dependencies: []
documentation:
  - docs/remote-architecture.md
  - docs/architecture.md
  - docs/remote-threat-model.md
priority: medium
type: feature
ordinal: 792000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
The user's words (2026-12-31): "Scope out and file an epic to allow our app to run as a server headless on some server. Ideally this would be a shared rust component reusable by the desktop app. Goal is to have a server that runs my workers and I control with a phone."

Today threads and workers run only inside the desktop app on the user's Mac. When the Mac sleeps or shuts down, or the app is closed, task leads, workers, epic workflows and scheduled tasks stop. The phone app (epic TASK-360) can only reach a desktop that is running. A host that runs on a server with no screen keeps this work going, and the phone controls it from anywhere.

## Confirmed decisions (user, 2026-12-31)
1. **The Rust feasibility study decides how the host is built.** "The host" is the part that runs threads and workers; today it is Electron main. The user chose to run TASK-442.1 (Investigate the feasibility of rewriting pi-gui in Rust) before deciding, and TASK-442.1 now lists this server as a requirement. The two ways weighed with the user: one shared host in TypeScript now, moved to Rust later through epic TASK-442; or a new Rust host now, with the desktop moving onto it once it does everything the TypeScript host does. The host subtask of this epic waits on the study.
2. **The server runs on Linux and on macOS.** Linux for an always-on cloud or home server. A Mac (for example a Mac mini) for workers that need Xcode or macOS. Workers on a Linux server cannot run Mac-only checks such as iOS builds, iOS UI tests and macOS-only desktop tests. TASK-544 (drop Linux and Windows desktop support) got a note to keep what the Linux server needs.

## The user's wish for the shape
"Ideally this would be a shared rust component reusable by the desktop app": the desktop and the server run the same host, so host features are not built twice. Whether that host is Rust now or later follows the study.

## Proposals (not yet confirmed by the user)
- The phone reaches the server the way it reaches the desktop today: through the relay, end-to-end encrypted, with no open ports on the server.
- One-time setup (install, sign-ins, projects, pairing) happens in a terminal on the server, for example over SSH. Daily use happens on the phone.

## What exists today
- The phone app and the relay (epic TASK-360, docs/remote-architecture.md): pairing by QR code, an end-to-end encrypted channel through the relay, thread list, live transcript, send, steer, queue and stop, every card, new threads, model choice, lead decision settings, backlog, merge queue, pause, uploads and push notifications.
- The protocol, the encryption and the phone bridge are Rust crates (crates/pi-remote-protocol, crates/pi-remote-node). The phone and the desktop window share the Rust client core (crates/pi-client-core, TASK-473.17).
- The host is Electron main (apps/desktop/electron, see docs/architecture.md). On 2026-12-31 it held about 62,000 non-test lines of TypeScript, about 50,000 of them host logic rather than windows, IPC and platform adapters: projects and worktrees, conversations, worker orchestration, epic workflows, merge queue, scheduled tasks, persistence and the phone API. pi runs in separate runtime processes (packages/pi-sdk-driver). 25 non-test files there imported Electron: windows, IPC, dialogs, notifications, the keychain, image decoding and the three process spawners. The phone bridge runs only on macOS today.
- A Mac that stays on can already run the desktop app with the phone paired. It still lacks running with no window, starting by itself after a reboot, and setup without a screen.

## Naming
The user's rule (2026-12-23, in the TASK-360 notes): "I want all branding to be swappable later that is user facing. And things like non user facing I want to be generic so I don't need to touch them when I change names." Service, binary, folder and crate names for the server are generic and carry no brand.

## Out of scope (possible later tasks, filed only if the user asks)
- One phone switching between several hosts, for example the Mac and the server. Today a phone holds one pairing, so pairing it with the server replaces its desktop pairing.
- The desktop app showing or controlling the server's threads.
- Adding a project on the server by cloning a git URL, from the terminal or the phone.
- Signing in on the server to MCP servers that need a browser (OAuth).
- Android or web clients, several users on one server, Windows servers.

## Related tasks
- TASK-360: the iOS companion epic this builds on. Its subtask TASK-360.54 needs "a hosted paired desktop" for App Review, which a server host could provide.
- TASK-442 and TASK-442.1: the Rust rewrite epic and its feasibility study.
- TASK-544: drops Linux and Windows desktop support.
- TASK-401: no process outlives pi-gui on Linux. TASK-399 did the same on macOS.
- TASK-470: model choice on pi's built-in providers and plan sign-ins; it retires the bundled Claude bridge.
- TASK-180: first-run setup wizard and setup health check.
- TASK-28 (archived): an older, narrower idea that ran single workers' tools on another machine over SSH.

## Order
Feasibility study (TASK-442.1) -> the host runs headless and is shared with the desktop -> phone pairing and control, sign-ins, projects, service install and threat model in parallel -> lifecycle work on the server (also after sign-ins) -> proof from the phone alone. Dependencies are recorded on each subtask. Not an epic workflow yet: the user decides when to run it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A server with no screen, on Linux or on macOS, keeps running the user's threads and workers while the user's Mac is off or asleep
- [ ] #2 From the phone alone, the user pairs with the server, follows, steers and stops its threads, answers every card, and starts new threads and tasks
- [ ] #3 The desktop app and the server run the same host, built the way TASK-442.1 recommends
- [ ] #4 A full task from discuss to merged pull request ran on the server, driven only from the phone
<!-- AC:END -->
