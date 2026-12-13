---
id: TASK-30
title: Where OpenSpec files live for repositories the user does not own
status: To Do
assignee: []
created_date: '2026-12-05T18:04:56Z'
updated_date: '2026-12-13T17:24:10Z'
labels:
  - openspec
  - chief
milestone: m-1
dependencies:
  - TASK-15
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
priority: medium
type: task
ordinal: 30000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the lifecycle's contract is an OpenSpec change kept in the repo's `openspec/` folder. That is fine in a repo the user owns. In a repo owned by someone else (an employer's, an open source project's), committing an `openspec/` folder and its changes into a PR may be unwelcome.

What is known:
- When the design was written, no repo under `~/Projects` had an `openspec/` folder. This fork has one now.
- The lifecycle plugin reads the change from the task's worktree: the Design -> Build gate runs `openspec validate` on it and parses its scenarios, the edit guard allows edits under `openspec/` before approval, and the always-on instructions apply in any repo that has an `openspec/` folder. In a repo without one the lifecycle is passive.
- The PR lists the scenarios and their evidence.

Status: this is open question 2 of the design, "Where do OpenSpec files live?". It is NOT decided. The recommendation is the design writer's: commit `openspec/` into repos the user owns; for other repos keep the change outside the repo in the Chief's folder (`~/.pi/chief`) and paste the scenarios into the PR description.

Open questions:
- Does the user accept the recommendation?
- How the plugin knows a repo is "not the user's" (the Chief's registry knows the owner; the plugin alone does not).
- How the gates and the edit guard find and allow a change that lives outside the worktree.
- Where the evidence file and review log go in that case.
- Whether a change kept in the Chief's folder makes this depend on the Chief being built.
- What happens to the change at Done, since archiving normally happens inside the repo.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The user's answer to open question 2 is recorded as an OpenSpec spec in this repo with a Verified by command per scenario
- [ ] #2 If the recommendation is adopted: after a full task in a repo the user does not own, git diff --name-only <base>...HEAD lists no path under openspec/
- [ ] #3 If the recommendation is adopted: gh pr view --json body for that task contains every scenario of the change
- [ ] #4 If the recommendation is adopted: the Design to Build gate and the Build to PR gate run against the change stored outside the repo and fail on a scenario with no Verified by command
- [ ] #5 In a repo the user owns, the change is committed under openspec/ in the PR as today
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:24:10Z

---

Closed in the 2026-12-13 backlog trim: obsolete, because the code or process it refers to has changed since it was filed. Plan tasks (no OpenSpec files) now cover repositories where an openspec/ folder is unwelcome.

---
<!-- COMMENTS:END -->
