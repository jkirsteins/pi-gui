---
id: TASK-563.1
title: The host runs on a server with no screen, and the desktop runs the same host
status: To Do
assignee: []
created_date: '2026-12-31T10:12:52Z'
updated_date: '2026-12-31T14:59:05Z'
labels:
  - server
  - architecture
dependencies:
  - TASK-563.11
  - TASK-563.12
documentation:
  - docs/architecture.md
  - docs/remote-architecture.md
  - >-
    backlog/docs/doc-5 -
    Should-pi-gui-be-rewritten-in-Rust-Feasibility-report-TASK-442.1.md
  - backlog/docs/doc-4 - Rust-feasibility-study-evidence-TASK-442.1.md
parent_task_id: TASK-563
priority: medium
type: feature
ordinal: 793000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: today the code that runs threads and workers (the host) is Electron main, so threads run only while the desktop app is open on the Mac. Epic TASK-563 needs the host on a server with no screen, on Linux and on macOS (user decision, 2026-12-31), and one host shared by the desktop and the server. The user's words: "Ideally this would be a shared rust component reusable by the desktop app."

The feasibility study TASK-442.1 answered how the host is built (backlog doc-5, sections 1, 8 and 12): one shared TypeScript host now, with pieces moved to Rust later through epic TASK-442 only where a measurement shows a gain. This epic owns the host work. On 2026-12-31 it was split along the study's path: TASK-566 (step 0), TASK-563.10 (step 1), TASK-563.11 and TASK-563.12 (step 2), then this task and TASK-563.13 (step 3). This task is the command that starts the host with no window (step 3), and the user's use of the desktop on the shared host before the rest of the epic goes on (step 4). The study's suggested split is in the notes.

The study's proposal for the start command, not binding (backlog doc-4, way A, pull request 4): a data folder; a clean environment at start, with no PI_GUI_ variables inherited; a lock so that two hosts never share a data folder; and a stop signal that ends the runtimes and saves state, like quitting the desktop app. Process cleanup on Linux overlaps TASK-401 and TASK-563.6. The study did not run orchestration, epic workflows, scheduled tasks, the MCP process or the phone bridge headless.

The server's setup runs in its terminal (TASK-563.3) and on the paired phone (TASK-563.9), with the steps of the desktop's first-run setup (TASK-470.7). Today the setup decision of TASK-470.7 is made in Electron main and saved in ui-state.json.

Read the confirmed decisions in epic TASK-563 before starting.

Needs TASK-563.11 and TASK-563.12.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On a Linux server and on a Mac, one command starts the host with no window and without the desktop app, and a thread runs: a sent message gets a streamed reply, and Stop ends the run
- [ ] #2 The host keeps its projects, threads, transcripts and settings across a restart, and threads running at a stop end the way they do when the desktop app quits
- [ ] #3 A second host started on the same data folder does not start, and says why
- [ ] #4 Before this task's pull request merges, the user has used the desktop app on the shared host for 2 to 3 days, and every regression found is fixed or filed
- [ ] #5 Focused tests cover the headless start, send, stream, Stop and restart on Linux and on macOS, and docs/architecture.md describes the host and what the desktop and the server each add to it
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Answer from TASK-442.1, 2026-12-31 (doc-5, sections 8 and 12): build one shared TypeScript host now; pieces move to Rust later through TASK-442, only where a measurement shows a gain. This task owns the host work and comes before TASK-442.

Suggested split (6 to 8 pull requests, estimated 1.5 to 4 days elapsed; 2 to 5 with the phone bridge on Linux and packaging):
0. Find the cause of TASK-566 (lost first message in headless runs on macOS).
1. A host package that imports no Electron, with a HostPlatform interface for starting processes, storing secrets, reading image sizes, opening links and finding folders. Mostly file moves; needs a short pause in other host changes.
2. Split main.ts into host and desktop shell; in parallel, the Node version of HostPlatform.
3. Headless start command with focused tests (send, stream, Stop, restart) on Linux and macOS; phone bridge on Linux in parallel.
4. Two to three days of desktop use on the shared host.

Proven by a spike: the store ran under plain Node on macOS and Linux arm64, started real pi runtimes and streamed; Stop worked. Not run headless: orchestration, workflows, scheduled tasks, the MCP process, the phone bridge.

Split on 2026-12-31 along the steps above: step 0 is TASK-566, step 1 TASK-563.10, step 2 TASK-563.11 and TASK-563.12, step 3 this task and TASK-563.13 (the phone bridge on Linux), and step 4 stays in this task. The server package (doc-4, way A, pull request 6) is TASK-563.6.
<!-- SECTION:NOTES:END -->
