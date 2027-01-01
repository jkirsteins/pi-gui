---
id: TASK-584.4
title: >-
  A host that was stopped, restarted or moved keeps its pairings, and clients
  and threads continue where they were
status: To Do
assignee: []
created_date: '2027-01-01T18:17:10Z'
updated_date: '2027-01-01T19:19:03Z'
labels:
  - server
  - remote
dependencies:
  - TASK-563.6
  - TASK-563.2
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
parent_task_id: TASK-584
priority: low
type: feature
ordinal: 840000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "I was thinking more about how to keep a registered counterparty not lose its connection during a scale down and scale back up. I don't want to keep re registering a host etc. And we have to gracefully be able to remember relevant state on the client or queue messages etc."

Since the reshaping on 2027-01-01 the server host is meant to stay small and always on, and bursts go to executors (TASK-584.7). This task is no longer the answer to the bursts. It still matters for every host that restarts: an update, a reboot, a move to another machine, or a server the user stops in a quiet month.

What already holds (backlog doc-6, section 7):
- A pairing is to a key, not to a machine. The relay room's id is the hash of the host's relay key, and the host and the client both dial out to the relay.
- To a client, a stopped host is "desktop offline". The phone core keeps its last view, marked stale, saves waiting messages, and gets a full snapshot without pairing again when the host is back (openspec/specs/remote-client-core).
- Nothing changes on a stopped host, so the stale view is exact and a waiting message still fits. Message ids make sure pi gets each message at most once (openspec/specs/sent-messages).
- Pause all ends each run at the end of its step, and pause state and queued messages survive a restart (openspec/specs/thread-pause).

Gaps, each with a proposal that the user has not confirmed:
1. The relay forgets a phone it has not seen for 30 days. The phone's next proof is refused as "not paired" and the phone ends the pairing (close code 4447, apps/relay/README.md). This also holds for the desktop host today. Proposal: the host's device list is the authority and the relay's stored key is a cache, which the host renews for a device it knows. Read from the README, not tried: reproduce it first.
2. A stop signal is not a pause. Proposal: on a stop signal the host pauses every tree, waits a set time for the current steps, then cuts them off. At the next start it continues the trees that the stop paused, and leaves alone the ones the user paused.
3. Clients cannot tell "stopped on purpose" from "lost". Proposal: before it stops, the host tells its clients why it leaves.
4. Scheduled tasks do not fire on a stopped host. A decision for the user: fire a missed run once at the start, or skip it.

Read TASK-584 and doc-6 (section 17 first) before starting. Milestone 2.

Needs TASK-563.6 (the server as a service) and TASK-563.2 (a phone paired with a server).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After the server is stopped, moved to another machine with the same data disk, and started, its projects, threads, sign-ins and paired devices are there, and every client reconnects without pairing again
- [ ] #2 A client that was not opened for longer than the relay's idle limit for a phone reconnects without pairing again, once the host is back
- [ ] #3 On a stop signal, running threads end at the end of their current step, or are cut off after a set time, and after the start the threads that the stop paused continue, while threads the user paused stay paused
- [ ] #4 While a host is stopped, each client shows its last view of that host as stopped, not as lost, and lets the user write messages
- [ ] #5 Messages written while the host was stopped arrive once and in order after it starts, also when the client app was closed in between
- [ ] #6 A scheduled run missed while the host was stopped is handled the way the user decided, and the clients show it
- [ ] #7 Focused tests cover a stop with running threads, a start on a copy of the data folder, and a client that comes back after the idle limit
<!-- AC:END -->
