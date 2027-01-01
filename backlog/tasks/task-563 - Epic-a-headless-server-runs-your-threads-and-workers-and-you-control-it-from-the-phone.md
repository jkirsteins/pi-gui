---
id: TASK-563
title: >-
  Epic: a headless server runs your threads and workers, and you control it from
  the phone
status: To Do
assignee: []
created_date: '2026-12-31T10:12:13Z'
updated_date: '2027-01-01T20:30:00Z'
labels:
  - server
  - remote
  - epic
dependencies: []
documentation:
  - docs/remote-architecture.md
  - docs/architecture.md
  - docs/remote-threat-model.md
  - >-
    backlog/docs/doc-5 -
    Should-pi-gui-be-rewritten-in-Rust-Feasibility-report-TASK-442.1.md
  - backlog/docs/doc-4 - Rust-feasibility-study-evidence-TASK-442.1.md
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
1. **The Rust feasibility study decides how the host is built.** "The host" is the part that runs threads and workers; today it is Electron main. The user had the study (TASK-442.1) run first, in its own task: "Run the feasibility study in a separate task so we don't have to guess." **Its answer** (backlog doc-5, sections 1, 8 and 12): one shared TypeScript host for the desktop and the server now. Pieces move to Rust later through epic TASK-442, one at a time, only where a measurement shows a gain; it proposes at least 200 MB less host memory after a day of real use, or a host stall of 500 ms or more removed. So this epic comes before TASK-442 and owns the host work. A Rust host now was estimated at 9 to 22 days against 1.5 to 4, with two hosts side by side the whole time.
2. **The server runs on Linux and on macOS.** Linux for an always-on cloud or home server, a Mac (for example a Mac mini) for workers that need Xcode or macOS. A Linux server cannot run Mac-only checks such as iOS builds, iOS UI tests and macOS-only desktop tests. TASK-544 (drop Linux and Windows desktop support) got a note to keep what the Linux server needs.
3. **Setup happens in the server's terminal or on the paired phone.** The user's words: "Also consider that setup can happen via cli or a paired phone. I assume setup is provider login etc. So we could pair phone and finish connecting there." Only installing the server and pairing the phone need the terminal. The rest (model sign-ins, GitHub, the default model, the first project) can be done on the phone or in the terminal.
4. **Setup builds on the app's first-run setup.** The user's words: "Consider the ongoing onboarding work happening in a separate thread." That is TASK-470.7: on a first start the desktop asks which makers to use (Anthropic, OpenAI), signs in to a plan or adds an API key for each, and saves one default model with its billing type and one default effort. Its pull request #327 was ready on 2026-12-31. TASK-180 (To Do) plans to add a wizard and a health check for what the lifecycle needs. The server offers the same steps, not a second setup flow.

## The user's wish for the shape
"Ideally this would be a shared rust component reusable by the desktop app": the shared host comes first, and Rust follows piece by piece where it pays (decision 1). The protocol, the encryption and the phone bridge are already Rust.

## Proposal (not yet confirmed by the user)
The phone reaches the server the way it reaches the desktop today: through the relay, end-to-end encrypted, with no open ports on the server.

## The host work, along the study's path (doc-5 section 12)
| Step | Tasks | Outcome |
| --- | --- | --- |
| 0 | TASK-566 | The cause of a lost first message in headless runs is found |
| 1 | TASK-563.10 | The host's code needs no Electron. It moves code in apps/desktop/electron, which got about 945 commits in 30 days, so the study proposes a short pause in other host changes while it lands. |
| 2 | TASK-563.11, TASK-563.12 | The host starts apart from the desktop's windows; without Electron it starts its processes and keeps its secrets |
| 3 | TASK-563.1, TASK-563.13 | One command starts the host with no window on Linux and macOS; the phone bridge runs on Linux |
| 4 | TASK-563.1 | 2 to 3 days of the user's desktop use on the shared host, before the rest of the epic |

An epic workflow waits only on subtasks of its own epic. TASK-566 and TASK-470.7 are outside this one: finish them before TASK-563.10 and the setup subtasks (TASK-563.3, TASK-563.9) start.

## What the study found (2026-12-31)
- The host's core ran without Electron on macOS and Linux arm64: real pi runtimes, a streamed reply, Stop. Not run headless: orchestration, epic workflows, scheduled tasks, the MCP process, the phone bridge with a live relay.
- Node stays on the server, because pi runs in Node. The server must ship Node, which Electron supplies today.
- Plan sign-ins on a server: doc-5 section 5. One server serves one plan holder: both makers forbid sharing an account. Neither says whether many workers running all night count as ordinary individual use.
- Not tested: x86_64 Linux, real providers and plan sign-ins.

## What exists today
- The phone app and the relay (epic TASK-360, docs/remote-architecture.md): pairing by QR code, an end-to-end encrypted channel, thread list, live transcript, send, steer, queue and stop, every card, new threads, model choice, backlog, merge queue, pause, uploads and push notifications. The phone finishes MCP server sign-ins for its host (openspec/specs/mcp-sign-in). It has no model sign-ins or app-wide defaults; it picks a model per thread.
- The phone's New project (TASK-347.4) creates a project in a folder picked from suggested base folders. The phone cannot browse the host's disk or add a folder that already exists.
- The host is Electron main (apps/desktop/electron, docs/architecture.md): about 50,000 of its 62,000 non-test lines on 2026-12-31. pi runs in separate runtime processes (packages/pi-sdk-driver).
- A Mac that stays on can already run the desktop app with the phone paired. It lacks running with no window, starting by itself after a reboot, and setup without a screen.

## Naming
The user's rule (2026-12-23, in the TASK-360 notes): "I want all branding to be swappable later that is user facing. And things like non user facing I want to be generic so I don't need to touch them when I change names." Service, binary, folder and crate names for the server are generic and carry no brand.

## Out of scope (possible later tasks, filed only if the user asks)
- One phone switching between several hosts, for example the Mac and the server. Today a phone holds one pairing, so pairing it with the server replaces its desktop pairing. Filed on 2027-01-01 as TASK-584.1, a proposal.
- The desktop app showing or controlling the server's threads. Filed on 2027-01-01 as TASK-584.2, a proposal.
- Adding a project on the server by cloning a git URL, from the terminal or the phone. Until then, an existing repository reaches the server through the terminal.
- Signing in to MCP servers in the server's terminal. The phone's MCP sign-in is in scope through TASK-563.2.
- Android or web clients, several users on one server, Windows servers.

## Related tasks
- TASK-360: the iOS companion epic this builds on. Its TASK-360.54 needs "a hosted paired desktop" for App Review, which a server could provide.
- TASK-442: the Rust rewrite epic. TASK-442.1 is its feasibility study (report doc-5, evidence doc-4).
- TASK-470: model choice on pi's built-in providers. TASK-470.20 decides which Claude plan sign-in pi-gui keeps; TASK-470.14 proves ChatGPT plan billing.
- TASK-470.7 and TASK-180: the app's first-run setup, and its planned wizard and health check.
- TASK-544: drops Linux and Windows desktop support. TASK-401: no process outlives pi-gui on Linux.
- TASK-28 (archived): an older idea that ran single workers' tools on another machine over SSH.
- TASK-584: the epic for several hosts and clients, filed on 2027-01-01 after a design discussion (backlog doc-6). It builds on this epic and is not confirmed by the user. Section 10 of doc-6 lists what to keep in mind while building this epic.

## Order
TASK-566 -> the host needs no Electron (TASK-563.10) -> the host apart from the windows, and the host without Electron (TASK-563.11, TASK-563.12) -> headless start and the phone bridge on Linux (TASK-563.1, TASK-563.13) -> pairing, setup in the terminal, service install and threat model -> setup on the phone, projects, and lifecycle work on the server -> proof from the phone alone (TASK-563.8). Dependencies are recorded on each subtask. Not an epic workflow yet: the user decides when to run it.

Added on 2027-01-01, at the user's word ("it might be preferable to allow configuring the host fully via the phone instead of requiring ssh connections"): TASK-563.14, the phone configures a server fully after install and the first pairing. It comes after TASK-563.9. The proof TASK-563.8 does not wait for it (the user agreed on 2027-01-01).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A server with no screen, on Linux or on macOS, keeps running the user's threads and workers while the user's Mac is off or asleep
- [ ] #2 Installing the server and pairing the phone happen in the server's terminal; the rest of setup, such as model sign-ins, can be finished on the phone or in the terminal
- [ ] #3 From the phone alone, the user follows, steers and stops the server's threads, answers every card, and starts new threads and tasks
- [ ] #4 The desktop app and the server run the same host, built the way TASK-442.1 recommends
- [ ] #5 A full task from discuss to merged pull request ran on the server, driven only from the phone
<!-- AC:END -->
