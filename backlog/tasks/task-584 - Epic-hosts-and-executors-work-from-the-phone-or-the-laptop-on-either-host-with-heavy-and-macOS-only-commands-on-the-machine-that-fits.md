---
id: TASK-584
title: >-
  Epic: hosts and executors: work from the phone or the laptop on either host,
  with heavy and macOS-only commands on the machine that fits
status: To Do
assignee: []
created_date: '2027-01-01T18:16:43Z'
updated_date: '2027-01-01T19:26:10Z'
labels:
  - server
  - remote
  - epic
dependencies:
  - TASK-563
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
  - docs/remote-architecture.md
  - docs/remote-threat-model.md
priority: medium
type: feature
ordinal: 836000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
The user's words (2027-01-01): "How could we decentralize the paradigm. I want to be able to work while my home computer is unavailable." and "My main criteria is that I can work while at the laptops and while out and about, and sometimes I need the laptop due to its macOS and sometimes I don't. Laptop is frequently overloaded and a server could be better for task parallelization when I don't need macOS. Also I have bursts when I work and in peak hours I could use a powerful server and in off days or off weeks I could scale it down."

On executors, the same day: "Keep only desktop as a host, and phone as a clients but allow remote workers. The desktop can execute commands locally or via an ssh on a registered executor (of which there can be many with different properties)." and "maybe there should be mixed modes so that we can work if eg host is on a laptop which is unavailable."

On the order: "consider how to move towards the end result in incremental valuable milestones. I think I'd love to be able to work on pi-gui itself from the phone, directly on the server, so the first step could be just a regular server-is-host shape." and "I have iOS apps and I'd love to work on them offloading a lot of stuff to the server and keep only macOS specific work on the laptop."

Epic TASK-563 gives one server host that one phone controls. With it alone, pairing the phone with the server replaces its desktop pairing, a task on the server cannot get a macOS check, and the laptop still runs every test and build of its own threads.

## Status
This epic is the result of a design discussion on 2027-01-01, written up in backlog doc-6. The user's words: "I want the result of our discussion to land as backlog updates, we won't work on it yet." The shape below replaced an earlier one the same day, and the user said "Yes, apply it" to it. The quoted words are the user's. The details in the subtasks are proposals. Not an epic workflow. Read doc-6, section 17 first, before starting any subtask.

## The shape (doc-6, section 3)
- Two hosts for now: the Mac and one small server that is always on. A host runs threads and owns their state. A client (the phone, later also the desktop window) shows a host and sends commands.
- Executors: a host runs a command at a commit on a registered machine chosen by label. An executor holds no threads, sign-ins or pairings, so it can be made for a burst and removed after it. This is the narrow form of the user's executor idea (doc-6, section 15).
- A pairing or a registration is a grant with a direction and a scope, refused unless given. Grants do not chain: the phone reaches the server through its own pairing, over its own link, also while the Mac is off (doc-6, section 13).
- A thread has exactly one host. Hosts and executors get source through git only, and the host's code, not the agent's instructions, makes sure it arrived (doc-6, section 14).
- Left out on purpose: commands forwarded through a third machine, thread state copied between hosts, automatic placement of work, a host that moves between machines, and one desktop host as the only host.

## Milestones (doc-6, section 17)
| Milestone | What the user can do then | Tasks |
| --- | --- | --- |
| 1. The server is a host | Work on pi-gui itself from the phone, on a server, while the Mac is off | Epic TASK-563. TASK-563.14 was added to it on 2027-01-01: the phone configures the server fully, with no terminal after install and the first pairing |
| 2. Two hosts on the phone | Keep the Mac and the server on the phone at once. A host that restarts keeps its pairings | TASK-584.1, TASK-584.4 |
| 3. iOS work on the server | Run an iOS task on the server, with its macOS checks on a Mac through CI | TASK-584.5 (needs TASK-206). TASK-584.10 is a spike on a compile check on Linux with xtool; nothing waits for it |
| 4. Heavy commands leave the host | Tests and builds run on a registered executor, also from the desktop host. A burst is a larger executor for a while | TASK-584.8, then TASK-584.7 and TASK-584.3 |
| 5. Only if still wanted | The server's threads in the desktop app. A whole thread's tools on an executor | TASK-584.2 with TASK-360.29, TASK-584.9 |

The threat model (TASK-584.6) goes along with milestones 2, 3 and 4. Milestone 4 does not need milestones 1 to 3, because executors work from the desktop host. It can come first if the overloaded laptop hurts most.

## iOS work on a Linux server (doc-6, section 16)
The agents, code that does not depend on Apple's frameworks, format and lint, and everything around the app run on Linux. Xcode builds, the simulator and UI tests need a Mac. So the server takes most of a task's elapsed time and little of its processor time. The lever for the laptop is a Mac that is not the laptop: a CI runner on a Mac that is always on, GitHub's macOS machines, or Xcode Cloud.

## Not filed (possible later tasks, filed only if the user asks)
- A client that introduces another, so a new host appears on the phone without a scan. Discussed on 2027-01-01; the user's words: "No don't file it yet, we're just discussing."
- Move an idle task from one host to another.
- Add a project to a host by cloning a git URL (also listed in TASK-563).
- Keep the backlog and the merge queue of one repository in step on two hosts (doc-6, section 11).
- Copy the setup (models, MCP servers, role models) from one host to another.
- A server that stops itself when idle, and starting a stopped server from a client.
- Diffs, files and a terminal of a remote host in the desktop app. A web client.

## Decisions for the user (doc-6, section 12)
1. Which Mac runs macOS checks when the laptop is off: none, a Mac that is always on, GitHub's macOS machines, or Xcode Cloud?
2. May the server hold a way to run commands on the laptop itself, or only on a separate Mac or through CI?
3. iOS projects: move logic into packages that build without Apple's frameworks, so that more tests run on Linux?
4. Which cloud provider for the small server and for burst executors?
5. When a stop is asked while threads run: how long does the host wait for the current steps?
6. A scheduled run that was missed while a server was off: fire once at the start, or skip?
7. Should executors (milestone 4) come before milestone 1?

## Related tasks
- TASK-563: the server host, milestone 1. TASK-563.2, TASK-563.6, TASK-563.8 and TASK-563.12 got notes on 2027-01-01.
- TASK-360.29: several devices on one host. Needed only by TASK-584.2.
- TASK-206 and TASK-35: checks proven by CI, and CI on the fork with macOS-only tests.
- TASK-187 (Done): turn cap and load pause. TASK-28 (archived): a worker's tools on another machine over SSH, the full form that TASK-584.9 measures.
- TASK-473.17 (Done): the desktop window and the phone share one client core.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Milestone 1: the user works on pi-gui itself from the phone, on a server, while the Mac is off (epic TASK-563)
- [ ] #2 Milestone 2: the phone shows the threads of the Mac and of the server at once, and a host that was restarted or moved keeps its pairings, its threads and the messages written meanwhile
- [ ] #3 Milestone 3: an iOS task runs on the Linux server from discuss to merged pull request, with its macOS-only checks run on a Mac without the user moving the task
- [ ] #4 Milestone 4: a host runs tests and builds on a registered executor chosen by label, also from the desktop host, and an executor can be added for a burst and removed after it with no pairing and no lost state
- [ ] #5 A pairing with one host gives no control over another host, and a host runs commands on another machine only where the user registered that machine for it
- [ ] #6 Each milestone is usable by itself before the next one starts
<!-- AC:END -->
