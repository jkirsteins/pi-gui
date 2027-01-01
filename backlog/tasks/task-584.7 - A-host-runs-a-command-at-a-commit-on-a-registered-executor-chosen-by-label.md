---
id: TASK-584.7
title: A host runs a command at a commit on a registered executor chosen by label
status: To Do
assignee: []
created_date: '2027-01-01T19:19:32Z'
updated_date: '2027-01-01T19:19:38Z'
labels:
  - server
  - runtime
  - lifecycle
dependencies:
  - TASK-584.8
documentation:
  - >-
    backlog/docs/doc-6 -
    Several-hosts-the-phone-the-desktop-app-and-servers-as-one-setup.-Design-discussion-2027-01-01.md
parent_task_id: TASK-584
priority: medium
type: feature
ordinal: 843000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "allow remote workers. The desktop can execute commands locally or via an ssh on a registered executor (of which there can be many with different properties)." and "Laptop is frequently overloaded", "in peak hours I could use a powerful server and in off days or off weeks I could scale it down." The load on a host comes from tests, builds and simulators, not from the agents, which mostly wait for the model (TASK-187).

Proposal, not confirmed by the user (backlog doc-6, section 15): the narrow form of the user's idea. A host runs a command at a commit on a registered executor chosen by label, and gets the log and the result. Agents still edit in the host's worktree, so the edit guard, the gates, diffs and checkpoints stay as they are. An executor holds no threads, sign-ins or pairings. It can be made for a burst and removed after it, and the phone needs no pairing with it.

- Where it hooks in: the lifecycle's gate and check runs, in code. Agents also run tests on their own in the shell tool; those move only if the agent uses a tool for it. TASK-584.8 measures how the load splits, and this task is sized after it.
- Source: by git. The host's code makes sure the commit is on the remote, and the executor fetches it. For work that is not committed, the host can push a throwaway ref, so that the task's branch gets no unfinished commits (doc-6, section 14).
- Reach: over SSH when the host can reach the executor, for example the desktop to a cloud machine. A laptop at home cannot be reached by a cloud server, so a laptop that serves as an executor must dial out itself.
- Trust: registering an executor lets the host run code there. Desktop to server points the right way. Server to the user's laptop does not: prefer a separate Mac or CI (TASK-584.5) for that. TASK-584.6 covers it.
- Each project must be set up on the executor: toolchains, dependencies, and files with secrets that git does not carry.

Not in this task: a whole thread's file and shell tools on an executor (TASK-584.9 is the spike), and automatic choice of executor by load.

Read TASK-584 and doc-6 (section 17 first) before starting. Milestone 4. It does not need the server host: it works from the desktop host.

Needs TASK-584.8 (the measurement).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The user registers an executor on a host with an address and labels, for example linux with 32 cores or macos with Xcode, and removes it again, and no pairing with a phone is needed
- [ ] #2 A lifecycle gate or check run that is set to run on an executor runs there at the task's commit, and the gate takes the log and the result
- [ ] #3 The host makes sure the commit is on the remote before the run, also for work that is not committed, and adds no unfinished commit to the task's branch
- [ ] #4 When the executor cannot be reached, the run waits with a visible state or fails with a message that says so, and the thread does not hang
- [ ] #5 A run that is stopped on the host ends on the executor, and no process of it is left there
- [ ] #6 The desktop host and the server host both use executors the same way
- [ ] #7 Focused tests cover a passing run, a failing run, an executor that is away and a stopped run, and the docs say how to set up a project on an executor
<!-- AC:END -->
