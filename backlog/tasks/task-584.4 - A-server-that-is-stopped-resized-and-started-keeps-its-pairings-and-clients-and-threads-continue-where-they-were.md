---
id: TASK-584.4
title: >-
  A server that is stopped, resized and started keeps its pairings, and clients
  and threads continue where they were
status: To Do
assignee: []
created_date: '2027-01-01T18:17:10Z'
updated_date: '2027-01-01T18:45:49Z'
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
priority: medium
type: feature
ordinal: 840000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "I have bursts when I work and in peak hours I could use a powerful server and in off days or off weeks I could scale it down." and "Scaling down a host doesn't necessarily have to be triggered from the phone. I was thinking more about how to keep a registered counterparty not lose its connection during a scale down and scale back up. I don't want to keep re registering a host etc. And we have to gracefully be able to remember relevant state on the client or queue messages etc."

So what triggers a stop is not part of this task: it may be the user in the provider's console, a schedule at the provider, or a machine the provider takes back. This task is about what survives.

What already holds (backlog doc-6, section 7):
- A pairing is to a key, not to a machine. The relay room's id is the hash of the host's relay key, and the host and the client both dial out to the relay. A new address or machine size is the same room, as long as the host's keys and its list of paired devices come back with the data folder.
- To a client, a stopped host is "desktop offline". The phone core keeps its last view, marked stale, saves waiting messages ("2 messages send when connected."), and after the host is back it gets a full snapshot without pairing again (openspec/specs/remote-client-core).
- Nothing changes on a stopped host, so the stale view is exact and a waiting message still fits when it arrives. Message ids make sure pi gets each message at most once (openspec/specs/sent-messages).
- Pause all ends each run at the end of its step. Pause state and queued messages survive a restart, and Resume all continues (openspec/specs/thread-pause).

Gaps, each with a proposal that the user has not confirmed:
1. The relay forgets a phone it has not seen for 30 days. The phone's next proof is refused as "not paired" and the phone ends the pairing (close code 4447, apps/relay/README.md). Proposal: the host's device list is the authority and the relay's stored key is a cache, which the host renews for a device it knows. This was read from the README, not tried: reproduce it first.
2. A stop signal is not a pause. Proposal: on a stop signal the host pauses every tree, waits a set time for the current steps, then cuts them off. At the next start it continues the trees that the stop paused, and leaves alone the ones the user paused.
3. Clients cannot tell "stopped on purpose" from "lost". Proposal: before it stops, the host tells its clients why it leaves.
4. While the view is stale a card answer sends nothing. It could wait like a message: the first answer to a card wins, so a late one is safe.
5. Scheduled tasks do not fire on a stopped server. A decision for the user: fire a missed run once at the start, or skip it.
6. Sign-ins may run out during weeks off (not checked). The host should ask the user to sign in again, and not fail threads.

Not in this task (possible later tasks): a server that stops itself when idle, and starting a stopped machine from a client.

Read TASK-584 and doc-6 before starting.

Needs TASK-563.6 (the server as a service) and TASK-563.2 (a phone paired with a server).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After the server is stopped, moved to a larger or smaller machine with the same data disk, and started, its projects, threads, sign-ins and paired devices are there, and every client reconnects without pairing again
- [ ] #2 A client that was not opened for longer than the relay's idle limit for a phone reconnects without pairing again, once the host is back
- [ ] #3 On a stop signal, running threads end at the end of their current step, or are cut off after a set time, and after the start the threads that the stop paused continue, while threads the user paused stay paused
- [ ] #4 While the server is stopped, each client shows its last view of that host as stopped, not as lost, and lets the user write messages
- [ ] #5 Messages written while the server was stopped arrive once and in order after it starts, also when the client app was closed in between
- [ ] #6 A scheduled run missed while the server was stopped is handled the way the user decided, and the clients show it
- [ ] #7 Focused tests cover a stop with running threads, a start on a copy of the data folder, and a client that comes back after the idle limit, and the server docs describe stopping and resizing
<!-- AC:END -->
