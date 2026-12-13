---
id: TASK-142
title: Offer to merge a ready pull request from a question card
status: Done
assignee: []
created_date: '2026-12-06T19:39:25Z'
updated_date: '2026-12-06T22:14:08Z'
labels: []
dependencies: []
references:
  - plugins/lifecycle/prompts/lead.md
  - openspec/changes/archive/2026-12-06-offer-archive-on-done/design.md
priority: high
type: feature
ordinal: 142000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In Monitor the lead tells the user in prose "I won't merge until you tell me to in this thread" and the user has to type "merge". Replace that with a question card, using the same pattern as TASK-70 (offer-archive-on-done): the lifecycle plugin raises the card itself from agent_settled, fire and forget, without the lead being told to ask.

Shape agreed with the user:
- When a lead's turn settles and the task stage is monitor, the plugin checks the PR itself (gh pr view: open, not draft, mergeable, all checks passed). Only then it shows "PR #N is ready. Merge it?" with Merge / Not yet.
- Merge sends "merge" to the lead as a user message, so the lead's existing merge steps run unchanged (re-check, gh pr merge --merge, pull the primary checkout, set_stage done, which then triggers TASK-70's archive card).
- Typing "merge" still works. The lead prompt stops asking in prose.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When a lead's turn settles in Monitor and its PR is open, not a draft, mergeable and green, a question card offers to merge, without the lead being told to ask
- [x] #2 Clicking Merge makes the lead merge exactly as if the user had typed merge
- [x] #3 No card is shown when the PR is not ready, for workers, for threads outside the lifecycle, or in other stages
- [x] #4 Not yet merges nothing
- [x] #5 Every scenario in the OpenSpec change has a runnable check
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Picked up 2026-12-06. OpenSpec change: offer-merge-when-ready (worktree pi/can-we-move-these-e3e470, draft PR #25). Spike: pi.sendUserMessage is not drawn in the transcript, so Merge sends a displayed custom message of type merge-approved instead; see the change's design.md.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #25 (merge commit 9f0bd3c3). A monitor-stage lead whose PR is ready gets a "PR #N is ready. Merge it?" card; Merge sends a visible merge-approved message that makes the lead merge. Follow-up notes in TASK-170.
<!-- SECTION:FINAL_SUMMARY:END -->
