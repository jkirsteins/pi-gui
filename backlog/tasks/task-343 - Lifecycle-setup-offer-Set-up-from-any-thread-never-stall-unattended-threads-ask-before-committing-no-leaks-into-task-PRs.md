---
id: TASK-343
title: >-
  Lifecycle setup offer: Set up from any thread, never stall unattended threads,
  ask before committing, no leaks into task PRs
status: To Do
assignee: []
created_date: '2026-12-12T11:12:08Z'
updated_date: '2026-12-13T17:45:00Z'
labels:
  - lifecycle
  - desktop
  - ux
dependencies: []
references:
  - openspec/specs/lifecycle-setup/spec.md
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/src/setup.ts
  - >-
    backlog/tasks/task-115 -
    Offer-lifecycle-setup-when-a-thread-starts-in-a-git-project-without-OpenSpec.md
priority: high
type: enhancement
ordinal: 384000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: in a git project without OpenSpec, the lifecycle plugin shows "Lifecycle off: no OpenSpec in this project" in the thread's status dock above the composer. But it offers the setup card only once, before a thread's first run (TASK-115, by design). Any thread past its first run, including threads restored after a restart and threads whose first run happened before the app had the setup offer, shows the "off" line but gives no way to turn the lifecycle on. Expanding the line shows only the same text again. The user hit this in the ragetetris thread "iOS Swipe Multiplayer Prototype": its first run (2026-12-06) predated the setup offer in the running app, and every later run shows the line with no offer. Today the only ways in are starting a new thread, or knowing to ask the agent to call `lifecycle_setup`.

Constraints from the existing setup spec (openspec/specs/lifecycle-setup/spec.md) that still hold:
- The setup runs only after the user confirms on a card, and commits only its own files in the primary checkout.
- A worktree with work of its own is left alone, and the lifecycle then starts with the next thread ("Lifecycle off: it starts with the next thread").
- A remembered decline for the project must not hide this action; using it after a decline works and clears the decline, as `lifecycle_setup` does.

Related: TASK-115 (the setup offer, Done), TASK-151 (after a setup, threads in older worktrees lose the off marker), TASK-154 (test that a restored thread gets no setup card; still true for the automatic card), TASK-149 (setup card stalls unattended threads), TASK-150 (lifecycle_setup without a UI).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In a task-worktree thread of a git project without OpenSpec, the "Lifecycle off" status line offers a visible Set up action at any point in the thread, including after its first run and after an app restart
- [ ] #2 Using the action shows the same confirm card as the lifecycle_setup tool, and nothing is set up or committed unless the user confirms
- [ ] #3 Confirming runs the setup with the same outcomes as lifecycle_setup: the accepting thread becomes the lead when its worktree is untouched, otherwise the status says the lifecycle starts with the next thread
- [ ] #4 The action works in a project that declined the setup before, and a successful setup clears the decline
- [ ] #5 Threads in the primary checkout, outside git, or already under the lifecycle show no such action
- [ ] #6 An end-to-end test on the Electron app covers the action in a thread past its first run
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-149: Setup card stalls unattended threads in projects without OpenSpec
From the review of PR 29 (TASK-115, change lifecycle-setup-offer). The setup card is awaited in before_agent_start (plugins/lifecycle/extensions/lifecycle.ts, around lines 357-375). Threads nobody is watching, such as scheduled-task threads and agent-created child threads with a plain prompt (no role brief) in a task worktree of a project that has not answered the offer, stall until someone answers a card they may never see. Decide which threads may be asked (for example only interactive input), and test that unattended runs are not held.

### TASK-151: After a setup, threads in older worktrees lose the lifecycle-off marker
From the review of PR 29 (TASK-115). lifecycle.ts lines 167 and 336: noOpenSpec becomes false once the primary checkout has OpenSpec. After a setup, threads in older worktrees (a thread that declined, or the accepting thread whose worktree had its own work) still run without the lifecycle. On later runs and after a restart they lose the 'Lifecycle off' marker and the no-lifecycle prompt: the silent state TASK-115 is about (overlaps TASK-146). The 'starts with the next thread' status (line 341) is also not restored after a restart. Also lines 608-612: after a successful lifecycle_setup, place is not located again, so that thread keeps the 'no OpenSpec in this project' status and a prompt telling it to call lifecycle_setup.

### TASK-152: The local setup commit leaks into every task PR until it is pushed
From the review of PR 29 (TASK-115). The setup commits in the primary checkout and does not push (like backlog setup). The fast-forward (lifecycle.ts around lines 295-306) brings that unpushed commit into the accepting task branch, and every later worktree branches from it, so every task PR contains 'chore: set up OpenSpec and agent instructions' until the user pushes the primary branch. At least say so in the acceptance notice; consider offering to push it.

### TASK-150: lifecycle_setup commits in the primary checkout without confirmation when the thread has no UI
From the review of PR 29 (TASK-115). lifecycle.ts around lines 596-608: when !ctx.hasUI, lifecycle_setup runs and commits in the user's primary checkout without any confirmation, although the lifecycle-setup spec says 'after the user confirms in a card' and prompts/no-lifecycle.md tells the agent 'It asks the user to confirm'. backlog_init has the same pattern, but here the commit lands in the primary checkout. Either refuse without a UI or align the spec and prompt.
<!-- SECTION:NOTES:END -->
