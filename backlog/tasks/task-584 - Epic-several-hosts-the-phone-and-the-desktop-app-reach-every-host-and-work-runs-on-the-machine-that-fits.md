---
id: TASK-584
title: >-
  Epic: several hosts: the phone and the desktop app reach every host, and work
  runs on the machine that fits
status: To Do
assignee: []
created_date: '2027-01-01T18:16:43Z'
updated_date: '2027-01-01T18:45:48Z'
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

The user also asked: "Could a desktop app pair phone AND pair one or multiple server apps? Then any one could control each other. Could this be a mesh with multiple desktop sessions interconnecting? Maybe the value could be eg providing environments. Run most of coding on eg Linux server but then use a macOS desktop agent to run iOS simulator tests etc. What could be valuable and what is overkill?"

Epic TASK-563 gives one server host that one phone controls. With it alone, pairing the phone with the server replaces its desktop pairing, the desktop app cannot show the server's threads, and nothing helps the user put work on the machine that fits.

Follow-up from the user, the same day: "Scaling down a host doesn't necessarily have to be triggered from the phone. I was thinking more about how to keep a registered counterparty not lose its connection during a scale down and scale back up. I don't want to keep re registering a host etc. And we have to gracefully be able to remember relevant state on the client or queue messages etc." On the shape: "What if we have a mesh but apply some policies on what can do what? Ultimately tho I'm fine keeping it simpler, just wondering about the transitive properties here." On source: "how would it work if different threads are in different environments? Source transfer via git + agent instructions to push/pull?"

## Status
This epic is the result of a design discussion on 2027-01-01, written up in backlog doc-6. The user's words: "I want the result of our discussion to land as backlog updates, we won't work on it yet." Only the quoted words are the user's. Everything else is a proposal that the user has not confirmed. Not an epic workflow. Read doc-6 before starting any subtask.

## Proposal (not confirmed by the user)
Two roles. A host runs threads and owns their state. A client shows a host's state and sends commands. The phone is a client. The desktop app is a host for its own threads and a client of other hosts.
- Every client pairs with several hosts, and every host with several clients. The client shows the hosts side by side.
- A pairing is a grant with a direction and a scope: who may command whom, and what. Today's one scope is full control of a host's threads. This is "a mesh with policies" where the policy is "refused unless granted" (doc-6, sections 3 to 5).
- Grants do not chain. A phone that controls the Mac does not control the server through the Mac. It controls the server through its own pairing, over its own link, also while the Mac is off. A break-in does travel along grants, so a grant should point from a more trusted machine to a less trusted one (doc-6, section 13).
- Left out on purpose: commands forwarded through a third machine, thread state copied between hosts, and automatic placement of work. A thread has exactly one host.
- Hosts share work through git and GitHub only: branches, pull requests, CI and the backlog in the repository. Agents decide what to do, and the host makes sure that the source arrived (doc-6, section 14).
- The user picks the host when starting work, helped by what each host says it offers.
- The server scales up and down as one machine that is stopped, resized and started. There is no fleet. What triggers a stop does not matter. Pairings, threads and waiting messages survive it (doc-6, section 7).
- A second, narrow scope of grant: a Mac may run a check at a commit for a Linux host, off by default (TASK-584.5).

## Judged overkill or convoluted (doc-6, section 5)
Hosts that forward commands or share thread state; one machine as the hub for the phone; automatic placement of threads; a fleet that grows by itself; accounts or a device group key instead of pairing; tools sent to another machine over SSH (archived TASK-28); a lead on one host with workers on another; moving a running turn.

## Subtasks
| Task | Outcome | Needs |
| --- | --- | --- |
| TASK-584.1 | The phone holds several hosts | TASK-563.2 |
| TASK-584.2 | The desktop app is a client of another host | TASK-563.2, TASK-360.29 |
| TASK-584.3 | Hosts show what they offer, and the user picks one | TASK-584.1 |
| TASK-584.4 | A server that is stopped, resized and started keeps its pairings, and clients and threads continue | TASK-563.6, TASK-563.2 |
| TASK-584.5 | macOS-only checks of a task on a Linux host run on a Mac | TASK-563.5, TASK-206 |
| TASK-584.6 | The threat model covers several hosts and clients | TASK-563.7 |

Proposed order: epic TASK-563 first, then TASK-584.1, then TASK-360.29 and TASK-584.2, then TASK-584.3, TASK-584.4, and TASK-584.5 last. TASK-584.6 goes with the first subtask that adds a way in.

## Not filed (possible later tasks, filed only if the user asks)
- Move an idle task from one host to another.
- Add a project to a host by cloning a git URL (also listed in TASK-563).
- Keep the backlog and the merge queue of one repository in step on two hosts (doc-6, section 11).
- Copy the setup (models, MCP servers, role models) from one host to another.
- Diffs, files and a terminal of a remote host in the desktop app.
- A paired client that introduces a new client or host, instead of one scan per pair.
- A server that stops itself when idle, and starting a stopped server from a client (doc-6, section 7).
- A web client.

## Decisions for the user (doc-6, section 12)
1. Is this the shape: pairings as explicit, directed, scoped grants, with no forwarding and no shared thread state?
2. Which Mac does macOS work when the user is away: the laptop, a Mac that is always on, or CI machines?
3. May a server send check requests to a Mac, or is CI the limit?
4. One sidebar with every host's projects, or a host switcher?
5. Which cloud provider, and is a small server that is always on acceptable instead of stop and start?
6. When a stop is asked while threads run: how long does the host wait for the current steps?
7. A scheduled run that was missed while a server was off: fire once at the start, or skip?

## Related tasks
- TASK-563: the server host this builds on. TASK-563.2, TASK-563.6 and TASK-563.12 got notes on 2027-01-01.
- TASK-360.29: several devices on one host. It becomes a prerequisite of TASK-584.2.
- TASK-473.17 (Done): the desktop window and the phone share one client core.
- TASK-206 and TASK-35: checks proven by CI, and CI on the fork with macOS-only tests.
- TASK-187 (Done): turn cap and load pause. TASK-28 (archived): tools on another machine over SSH.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The phone and the desktop app each show the threads of every host they are paired with, and the user follows, steers, stops and answers cards on any of them
- [ ] #2 While the laptop is off or asleep the user works on the server's threads from the phone, and at the laptop the user works on the server's threads in the desktop app
- [ ] #3 When starting a thread the user sees what each host offers, for example macOS with Xcode, and picks the host
- [ ] #4 After the server was stopped, resized and started, also after weeks off, no client pairs again, threads that ran at the stop continue, and messages written meanwhile arrive once
- [ ] #5 A task on a Linux host gets its macOS-only checks run without the user moving the task by hand
- [ ] #6 A pairing with one host gives no control over another host, and a host takes no command from another host except check requests that the user turned on
<!-- AC:END -->
