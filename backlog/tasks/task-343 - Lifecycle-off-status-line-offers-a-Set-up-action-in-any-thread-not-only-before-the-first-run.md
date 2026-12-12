---
id: TASK-343
title: >-
  "Lifecycle off" status line offers a Set up action in any thread, not only
  before the first run
status: To Do
assignee: []
created_date: '2026-12-12T11:12:08Z'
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
