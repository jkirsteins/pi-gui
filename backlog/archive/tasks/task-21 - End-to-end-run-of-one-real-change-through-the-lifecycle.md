---
id: TASK-21
title: End-to-end run of one real change through the lifecycle
status: Done
assignee: []
created_date: '2026-12-05T18:02:02Z'
updated_date: '2026-12-05T19:20:10Z'
labels:
  - lifecycle
  - gates
milestone: m-0
dependencies:
  - TASK-6
  - TASK-7
  - TASK-8
  - TASK-9
  - TASK-10
  - TASK-11
  - TASK-12
  - TASK-13
  - TASK-14
  - TASK-15
  - TASK-16
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: task
ordinal: 21000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the MVP is done only when pi-gui, running from the fork, has been used to take one small real change to the fork through the lifecycle. Unit tests and headless runs prove the parts; this proves the product, inside the app the user will actually use.

What the run is (build plan, Task 6): in the running fork, the user starts a Worktree thread on the pi-gui project. That thread is the task lead. It takes one small real change from Discuss to an open PR against `jk`:
- the design is refused until every scenario has a runnable check;
- the user approves in the popup;
- an implementer child on Sonnet and a verifier child on Opus appear as named, nested threads;
- a draft PR is opened at the first push;
- a PR Babysitter thread is started and scheduled.
Screenshots of the sidebar showing the named threads are captured.

The design's "MVP is done when" list, in full:
- the packaged or dev build of the fork launches;
- a task lead started in a worktree takes one small real change to the fork from Discuss to an open PR against `jk`, with an implementer child on Sonnet and a verifier child on Opus visible as nested threads;
- worker threads show their role in the sidebar;
- a PR Babysitter thread brings a PR with a failing check and an out-of-date branch back to green without being asked;
- the fork's backlog contains every item from the design, with the MVP items marked Done;
- an attempt to edit code before the design is approved is refused;
- a design with a scenario that has no runnable check is refused at the gate;
- an idea given to any thread ends up as a Backlog.md task in the right repo.

Constraints that apply: nothing that needs a real model reply can be checked until the user is signed in to pi (confirmed 2026-12-05). The PR must target `jkirsteins/pi-gui` base `jk`, never upstream. Nobody but the user merges it.

Instruction-only in the MVP, so expected to hold but not enforced by code: workers reporting back to the lead, and limits on what workers may touch beyond the stage gate.

Which change is used for the run is not decided; any small real change to the fork will do.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The dev or packaged build of the fork launches and a Worktree thread started on the pi-gui project shows a title starting '[Discuss]'
- [ ] #2 In that thread, an edit to a source file before approval is refused, and set_stage to build is refused while a scenario has no Verified by command
- [ ] #3 After the user confirms the approval popup, the sidebar shows an 'Implementer: <task>' child on Sonnet 5.5 and a 'Verifier: <task>' child on Opus 5.5 nested under the lead (screenshot saved)
- [ ] #4 gh pr list --repo jkirsteins/pi-gui --base jk shows the task's PR, opened as a draft at the first push and marked ready after the Build to PR gate
- [ ] #5 Every Verified by command of the change exits 0 when re-run in the worktree, and the evidence file records each one
- [ ] #6 A 'PR Babysitter: <task>' thread exists and brings the PR back to green after a failing check and a moved base branch, with no user message
- [ ] #7 An idea mentioned to a thread during the run appears in backlog task list --plain in the primary checkout
- [ ] #8 git -C <worktree> status --short prints nothing and git rev-list @{u}..HEAD --count prints 0 at the end of the run
- [ ] #9 gh pr list --repo minghinmatthewlam/pi-gui --author @me shows no PR from the run
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. A lead thread in a pi-gui worktree took the check-specs command from a one-paragraph request to an open, ready pull request (jkirsteins/pi-gui PR 1, base jk): spikes before design, design gate and approval popup, Implementer on Sonnet, Verifier, Reviewer and PR Babysitter on Opus, one review fix round. The user merges.
<!-- SECTION:FINAL_SUMMARY:END -->
