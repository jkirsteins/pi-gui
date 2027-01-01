---
id: TASK-584.5
title: >-
  A task on a Linux host gets its macOS-only checks run on a Mac, at the task's
  commit
status: To Do
assignee: []
created_date: '2027-01-01T18:17:12Z'
updated_date: '2027-01-01T18:46:17Z'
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
priority: low
type: feature
ordinal: 841000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's words (2027-01-01): "Run most of coding on eg Linux server but then use a macOS desktop agent to run iOS simulator tests etc." On a Linux server a macOS-only check only fails with a message (TASK-563.5). The user would have to move such a task to the Mac by hand.

The ways, simplest first (backlog doc-6, section 8):
1. Start the task on the Mac. No new code beyond TASK-584.3. Right for work that runs the simulator in a tight loop.
2. CI runs the check at the pushed commit, on a GitHub macOS machine or on a runner installed on the user's own Mac, and the lifecycle takes the result (TASK-206, TASK-35). No new protocol. The loop is slow: push, queue, run, read the log.
3. A Mac host takes a check request from a paired Linux host: repository, commit and a check that the project declares. It fetches the commit into a throwaway worktree, runs the check and returns the log and the result. Faster than CI. But the agents on the server write the project's checks, so this lets the server run code on the Mac. It must be off by default and turned on per pair of hosts. A Mac mini or a macOS virtual machine is a safer target than the personal laptop.
4. Not proposed: file and shell tools sent to the Mac over SSH (archived TASK-28), and a lead on Linux with workers on the Mac.

How the source gets there (backlog doc-6, section 14): the request names a commit. The tool that asks for the check, not the agent's instructions, makes sure that commit is on the remote, and the Mac fetches it itself. For work that is not committed, the tool can push a throwaway ref, so that the task's branch gets no unfinished commits. The user asked (2027-01-01): "Source transfer via git + agent instructions to push/pull?" Git, yes. Instructions alone are not enough here, because a check at the wrong commit passes or fails for the wrong code.

Way 3 is a second scope of grant next to full control: "may ask for a check" (doc-6, sections 3 and 13).

Proposal, not confirmed by the user: way 2 first. Build way 3 only if the loop through CI is measured and found too slow.

Decisions for the user: which Mac does this work while the user is away (the laptop, a Mac that is always on, or CI machines), and whether a server may send check requests to a Mac at all.

Read TASK-584 and doc-6 before starting.

Needs TASK-563.5 (lifecycle tasks on a server) and TASK-206 (a check proven by a CI job).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On a Linux host, a lifecycle task whose check needs macOS gets that check run on a Mac at the task's pushed commit, and the gate takes the result
- [ ] #2 The agent on the Linux host reads the check's log and result and acts on a failure
- [ ] #3 When no Mac is available the check waits with a visible state or fails with a message that says so, and it does not hang
- [ ] #4 A Mac runs checks for another host only after the user turned that on for that host
- [ ] #5 Focused tests cover a passing check, a failing check and no Mac available
- [ ] #6 The tool that asks for the check makes sure the commit is on the remote or refuses with a message, and the Mac fetches that commit itself
<!-- AC:END -->
