---
id: TASK-584.5
title: >-
  An iOS task runs on a Linux server: its Linux checks run there, and its
  macOS-only checks run on a Mac through CI
status: To Do
assignee: []
created_date: '2027-01-01T18:17:12Z'
updated_date: '2027-01-01T19:19:05Z'
labels:
  - server
  - lifecycle
  - macos
dependencies:
  - TASK-563.5
  - TASK-206
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
parent_task_id: TASK-584
priority: medium
type: feature
ordinal: 841000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "I have iOS apps and I'd love to work on them offloading a lot of stuff to the server and keep only macOS specific work on the laptop." and "Run most of coding on eg Linux server but then use a macOS desktop agent to run iOS simulator tests etc." On a Linux server a macOS-only check only fails with a message (TASK-563.5), so an iOS task cannot finish there.

What runs where for an iOS app (backlog doc-6, section 16):
- On the Linux server: the agents of every role, edits, review, git and pull requests; Swift packages that do not depend on Apple's frameworks; format and lint (pi-gui's own fork CI already lints its iOS app on Ubuntu); the app's back end and text files.
- Only on a Mac: Xcode builds, the simulator, UI tests, previews, signing and upload.

Proposal, not confirmed by the user: CI runs the macOS checks at the task's pushed commit, and the lifecycle takes the result (TASK-206). No new protocol. The Mac can be a runner installed on a Mac that is always on, a runner on the laptop (its jobs wait while the laptop is off), GitHub's macOS machines, or Xcode Cloud. Which one is a decision for the user. The loop is slow: push, queue, run, read the log. A faster way is an executor on a Mac (TASK-584.7, milestone 4).

A task must be able to say which of its checks need macOS, so that the Linux checks run on the server and only the rest goes to the Mac. How a project or a task declares that is for the designer.

How the source gets there (doc-6, section 14): the check names a commit. The host's code, not the agent's instructions, makes sure that commit is on the remote before it waits for the result.

Read TASK-584 and doc-6 (section 17 first) before starting. Milestone 3.

Needs TASK-563.5 (lifecycle tasks on a server) and TASK-206 (a check proven by a CI job).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On a Linux host, a lifecycle task for an iOS app goes from discuss to merged pull request, with every agent on the server
- [ ] #2 A check that needs macOS runs on a Mac through CI at the task's pushed commit, and the gate takes the result
- [ ] #3 A check that does not need macOS runs on the server, and a task says which of its checks need macOS
- [ ] #4 The agent on the server reads a macOS check's log and result and acts on a failure
- [ ] #5 When no Mac takes the check, it waits with a visible state or fails with a message that says so, and it does not hang
- [ ] #6 The host makes sure the commit is on the remote before it waits for the result, and does not rely on the agent's instructions for that
- [ ] #7 Focused tests cover a passing check, a failing check and no Mac available, and the docs say how to set up each kind of Mac
<!-- AC:END -->
