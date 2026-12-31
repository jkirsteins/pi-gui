---
id: TASK-563.1
title: The host runs on a server with no screen, and the desktop runs the same host
status: To Do
assignee: []
created_date: '2026-12-31T10:12:52Z'
updated_date: '2026-12-31T10:25:36Z'
labels:
  - server
  - architecture
dependencies:
  - TASK-442.1
documentation:
  - docs/architecture.md
  - docs/remote-architecture.md
parent_task_id: TASK-563
priority: medium
type: feature
ordinal: 793000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: today the code that runs threads and workers (the host) is Electron main, so threads run only while the desktop app is open on the Mac. Epic TASK-563 needs the host on a server with no screen, on Linux and on macOS (user decision, 2026-12-31). The user also wants one host for both, in their words: "Ideally this would be a shared rust component reusable by the desktop app."

How the host is built (language, process layout, what stays in Node) follows the recommendation of TASK-442.1, which the user chose to run first. The two ways weighed with the user on 2026-12-31: one shared host in TypeScript now, moved to Rust later through epic TASK-442; or a new Rust host now, with the desktop moving onto it once it does everything the TypeScript host does. If the recommended way is large, split this task into several subtasks under TASK-563 before building, and agree with epic TASK-442 which epic owns the host work, so it is not built twice.

Context on 2026-12-31: apps/desktop/electron held about 62,000 non-test lines of TypeScript, about 50,000 of them host logic. 25 non-test files there imported Electron: windows, IPC, dialogs, notifications, the keychain (safeStorage), image decoding (nativeImage) and the process spawners for pi runtimes, the MCP hub and the phone bridge. pi runs in separate runtime processes over a versioned protocol (packages/pi-sdk-driver/src/process).

The server's setup runs in its terminal (TASK-563.3) and on the paired phone (TASK-563.9), with the steps of the desktop's first-run setup (TASK-470.7). Today the setup decision of TASK-470.7 is made in Electron main and saved in ui-state.json.

Read the confirmed decisions in TASK-563 before starting.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On a Linux server and on a Mac, the host starts with no window and without the desktop app, and a thread runs: a sent message gets a streamed reply, and Stop ends the run
- [ ] #2 The desktop app runs the same host as the server, and its thread, worker and phone flows behave as before on the real desktop app
- [ ] #3 The host keeps its projects, threads, transcripts and settings across a restart, and threads running at a stop end the way they do when the desktop app quits
- [ ] #4 The host stores its secrets (phone keys, API keys) without a keychain prompt, and only the user that runs the host can read them
- [ ] #5 Focused tests cover the headless start and the shared host, and docs/architecture.md describes the host and what the desktop and the server each add to it
<!-- AC:END -->
