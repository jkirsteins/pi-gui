---
id: TASK-19
title: Backlog populated with everything discussed
status: Done
assignee: []
created_date: '2026-12-05T18:01:59Z'
updated_date: '2026-12-05T19:20:08Z'
labels:
  - backlog
  - docs
milestone: m-0
dependencies:
  - TASK-14
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: docs
ordinal: 19000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the user asked that the backlog in the fork hold everything discussed in the design, with full context, so it can be used later for posterity and to pick up work. The MVP is only the first thing to build; everything else in the design is the longer-term direction "and becomes backlog". Without this, the deferred items and the reasoning behind every decision live only in a conversation and one design document outside the repo.

Decided (MVP item 8):
- `~/Projects/pi-gui/backlog/` holds everything discussed in the design as Backlog.md tasks with full context: every MVP item and every deferred item, each with its reasoning, acceptance criteria and links.
- MVP items stay in the backlog and are marked Done, with what was actually built, by the time the MVP is finished. Deferred items stay open, in the design's order.
- Two milestones: `MVP` and `Later`.
- The backlog is written through the `backlog` CLI or its MCP server, not by editing files by hand, and auto-commit puts each change on `jk` as a small direct commit outside the PR flow.
- The user's writing rules apply: no em dashes, only characters typable on a standard keyboard.

What each task carries: a description with the context and the reasoning (why it exists, what was decided and why, what was ruled out), acceptance criteria that can be checked by running something wherever the design gives enough to write them, a reference to the design document, labels, and dependencies. For deferred items where the design is still open, the description says what is known and lists the open questions.

Sources: the design document, the build ledger (what was actually built and found), and the MVP build plan, all in the Obsidian vault folder `Pi Setup/`.

Marking the MVP tasks Done is part of the plan's close-out step, done with what was actually built recorded on each task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 backlog milestone list shows the milestones MVP and Later
- [ ] #2 backlog task list --plain lists one task for each MVP item and each deferred item of the design
- [ ] #3 Every file under backlog/tasks/ has a non-empty description, at least one acceptance criterion and a reference to the design document (checked by a script over the files)
- [ ] #4 LC_ALL=C grep -rn '[^[:print:][:space:]]' backlog/ prints nothing (only typable characters, no em dashes)
- [ ] #5 git status --short backlog prints nothing (every change was auto-committed on jk)
- [ ] #6 When the MVP is finished, every task in the MVP milestone is Done and records what was actually built; every task in the Later milestone is still open
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. 36 tasks written from the design; later tasks added by the build and by agents during the first real run.
<!-- SECTION:FINAL_SUMMARY:END -->
