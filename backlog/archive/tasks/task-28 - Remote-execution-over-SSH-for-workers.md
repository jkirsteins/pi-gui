---
id: TASK-28
title: Remote execution over SSH for workers
status: To Do
assignee: []
created_date: '2026-12-05T18:04:54Z'
updated_date: '2026-12-13T17:24:25Z'
labels:
  - remote
  - plugin
milestone: m-1
dependencies:
  - TASK-23
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
priority: medium
type: feature
ordinal: 28000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: goal 8 of the design. A task can be told to run its heavy work on a remote machine over SSH, for example ffmpeg encoding on a machine with more CPU or disk, while the agents stay visible in pi-gui.

Decided (design section 8):
- pi has no built-in remote agents, but its file and shell tools accept replaceable back-ends. An extension can make a thread's read, write, edit and shell tools act on another machine over SSH. The agent itself still runs locally and stays an ordinary visible thread in pi-gui.
- "Remote" is therefore a property of a worker thread: a worker (or all workers of a task) is bound to an SSH host and folder. The Chief and the task lead stay local, so requirements, OpenSpec files and the ledger stay on the Mac. (Writer's call.)
- The user chooses it: "use machine X for this task", or in the start popup, which lists host aliases from `~/.ssh/config`. Default is local. It is one more choice when a lead is created.

Candidate community packages, in order:
1. `@arnowei/pi-remote-workspaces` (preferred, first to try): routes all file and shell tools to a remote folder, binds per session and survives restarts, uses the system OpenSSH config, uses only popups and status text; needs Python 3.8+ on the remote.
2. `pi-ssh-remote`.
3. `pi-better-ssh`: adds an explicit `remote_bash` tool and leaves local tools local.
4. pi's bundled `ssh.ts` example adapted into the user's own package.
Community packages are third-party code running with the user's access: each is read before install and pinned to a version.

Not chosen: running a whole pi process on the remote machine (`pi-farm`, `@earendil-works/pi-env`). Those agents would not appear as threads in pi-gui.

To verify in a spike (not done): that the chosen package works inside pi-gui, and that a thread can be bound to a host at creation (pi-gui has per-thread extension flags) without the user typing a command in it.

Limits:
- pi-gui's worktree, diff and review panels show the local folder, not the remote one.
- A remote worker that must change code needs the repo, git credentials and tools on the remote.
- Remote commands are outside any local restrictions (see the task on limits).

Prerequisite the user does once per remote machine: a host alias in `~/.ssh/config` with key-based sign-in, and the host key accepted. When the design was written `~/.ssh/config` had no host entries.

Open questions:
- How the lifecycle's own checks behave for a remote worker: the edit guard, the gates' scenario commands and the always-push check all assume the local worktree.
- How remote binding is passed when a lead starts a worker (depends on the start-thread patch exposing extension flags).

This is deferred item 6 (build order step 4b), to be done once a remote machine is set up.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In a worker thread bound to host alias X, the shell tool running hostname prints the remote machine's name, and a file written with the write tool exists on the remote and not locally
- [ ] #2 In the lead thread of the same task, hostname prints the Mac's name
- [ ] #3 The worker was bound to the host when it was created, with no command typed into its thread by the user
- [ ] #4 After quitting and relaunching pi-gui, the worker is still bound to the same host
- [ ] #5 A thread created without choosing a host runs locally
- [ ] #6 The chosen package is listed in pi's settings with an exact pinned version
- [ ] #7 The worker's status text names the host it is bound to
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:24:25Z

---

Closed in the 2026-12-13 backlog trim: speculative or nice-to-have with no current demand. Restore it when it becomes a priority.

---
<!-- COMMENTS:END -->
