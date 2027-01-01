---
id: TASK-584.2
title: The desktop app connects to another host and shows its threads next to its own
status: To Do
assignee: []
created_date: '2027-01-01T18:17:07Z'
updated_date: '2027-01-01T19:19:00Z'
labels:
  - remote
  - desktop
  - architecture
dependencies:
  - TASK-563.2
  - TASK-360.29
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
  - docs/remote-architecture.md
parent_task_id: TASK-584
priority: low
type: feature
ordinal: 838000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "Could a desktop app pair phone AND pair one or multiple server apps? Then any one could control each other." At the laptop, the user wants to see and drive the server's threads in the desktop app. Today only the phone is a client, and TASK-563 leaves "the desktop app showing or controlling the server's threads" out of scope.

What exists:
- The desktop window and the phone run the same Rust client core (TASK-473.17, Done). The window gets its state from main through IPC, the phone through the remote protocol.
- A host pairs with exactly one phone today. TASK-360.29 lifts that, and a server needs it to have the phone and the desktop app at once.
- The relay admits only a phone that proves itself with App Attest (TASK-360.16). A desktop client has no such proof.
- The remote API shows less than the desktop window: no diffs, terminal, review panel, settings or extension views, and a transcript entry is cut to 8192 bytes (docs/remote-architecture.md).

Proposal, not confirmed by the user (backlog doc-6, sections 3 to 5): the first version gives the desktop app what the phone can do, on the threads of another host. The code lives in the shared client core, not in new TypeScript. As a client, the desktop app holds its own key per host, apart from its own host identity. Two desktop apps can each be a client of the other. Diffs, files and a terminal of a remote host are later tasks and need a data path without the relay's phone-size limits.

Grants do not chain (backlog doc-6, section 13). The desktop app's pairing with a server belongs to its window. Its host does not pass on the commands of its own clients, so a phone that is paired with the Mac reaches the server only through its own pairing with the server.

Decisions for the user: how the relay admits a desktop client, and one sidebar for every host or a host switcher.

Since the reshaping on 2027-01-01 this task is last (milestone 5, only if still wanted). With executors (TASK-584.7) the laptop does its own heavy work when the user sits at it. What is left for this task is continuing work at the desk that was started on the server. Until then the phone app and GitHub cover that.

Read TASK-584 and doc-6 (section 17 first) before starting.

Needs TASK-563.2 (a server to pair with) and TASK-360.29 (several devices on one host).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In the desktop app the user pairs with a server using a pairing code from the server's terminal, and the server lists the desktop app as a paired device that can be revoked
- [ ] #2 The desktop app shows the server's projects and threads, marked with the host's name, next to its own
- [ ] #3 On a server thread the desktop app does what the phone does: live transcript, send, steer, queue, Stop, every card, new thread and model choice
- [ ] #4 The phone and the desktop app are connected to the same server at the same time, and a card answered on one closes on the other
- [ ] #5 When the server is offline the desktop app says so, and the desktop app's own threads keep working
- [ ] #6 These features come from the shared client core, not from new TypeScript for the desktop only
- [ ] #7 Focused tests cover a desktop client against the fake host and against a local relay, on the real Electron surface
- [ ] #8 A phone that is paired only with the Mac sees and controls none of the server's threads through the Mac
<!-- AC:END -->
