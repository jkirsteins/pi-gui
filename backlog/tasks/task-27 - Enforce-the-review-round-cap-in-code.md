---
id: TASK-27
title: Enforce the review round cap in code
status: To Do
assignee: []
created_date: '2026-12-05T18:04:52Z'
updated_date: '2026-12-29T21:49:45Z'
labels:
  - review
  - gates
  - plugin
milestone: m-1
dependencies:
  - TASK-12
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
parent_task_id: TASK-305
priority: medium
type: feature
ordinal: 27000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the review rules cap fixing at 2 rounds so that review cannot loop forever. In the MVP that cap is only written in the lead's and reviewer's prompts. The design's own rule is that anything that must always hold is enforced by code, not by a prompt, and a cap that the model can talk itself past is not a cap.

What is known:
- Rule 5 of "Review without loops": at most 2 fix rounds. Then the lead stops and hands the user the remaining list. The bar is never lowered to finish, and the cap covers every phase.
- Why "every phase" matters: the arXiv paper "Humanize: Judgement Engineering for Agentic Coding" reports a run reaching 87 rounds because the review phase was exempt from the cap.
- Findings live in a review log file in the worktree, and the PR -> Done gate already reads it and fails while a blocking finding is open.
- The stage only changes through `set_stage`, and the plugin's state lives in files in the worktree so it survives a restart and history compression.
- Two more caps in the design are also prompt-only today: 3 failed attempts on one scenario during Build, and 3 attempts per distinct CI failure for the PR Babysitter.

The design does not say how to enforce the cap in code.

Open questions:
- Where the round count lives (the review log, or the task state file) and what marks the start of a fix round.
- What the code does at the cap: refuse a tool call, refuse a stage change, or put the remaining list to the user in a popup.
- Whether the user can grant one more round, and how that is recorded.
- Whether the two caps of 3 attempts are enforced by the same mechanism.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 node --test in plugins/lifecycle shows that with 2 fix rounds recorded for a PR, starting a third is refused by code and the refusal tells the lead to hand the remaining list to the user
- [ ] #2 The round count is read from a file in the worktree and is unchanged after the app is restarted
- [ ] #3 On a fixture PR that still has a blocking finding after 2 fix rounds, no third fix round starts even when the lead's prompt is told to continue
- [ ] #4 set_stage to done still fails while a blocking finding is open (the bar is not lowered at the cap)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: enforce-review-round-cap. Design agreed with the user (2026-12-15): lead-only start_fix_round tool, count in state.json, refusal at 2 rounds with the open BLOCKING list, designer guard on '## Review fix round N' headings above the count, count resets on going back to design, no one-more-round card. 3-attempt caps filed as TASK-398.

2026-12-15: this attempt stopped in build, before any code was written. The user narrowed epic TASK-305 to 305.14, 305.16, 305.18 and 305.19, so TASK-27 is dropped for now. The approved design (change enforce-review-round-cap: lead-only start_fix_round tool, count in state.json, refusal at 2 rounds, designer heading guard) stays only in the unpushed task worktree.

Lifecycle task "Review round cap in code" was dropped: The user narrowed epic TASK-305 to TASK-305.14, 305.16, 305.18 and 305.19, so TASK-27 is dropped for now.
<!-- SECTION:NOTES:END -->
