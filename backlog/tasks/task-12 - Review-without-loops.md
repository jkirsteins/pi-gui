---
id: TASK-12
title: Review without loops
status: Done
assignee: []
created_date: '2026-12-05T18:00:30Z'
updated_date: '2026-12-05T19:20:03Z'
labels:
  - review
  - plugin
milestone: m-0
dependencies:
  - TASK-11
  - TASK-14
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: feature
ordinal: 12000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: a fresh, open-ended review of a whole diff always finds something, so a loop of such reviews has no end. The fix is to define "done" before review starts and to make later passes checks, not reviews.

The six rules:
1. Done is fixed before review starts: the scenarios and the baseline checks. Review cannot add requirements. A new wish becomes a Backlog.md task.
2. Exactly one full review per PR, by a reviewer given the diff and the OpenSpec change.
3. A finding is blocking only if it is on lines the PR changed and is one of: it breaks a scenario; it is a bug shown by a failing test or a concrete reproduction; it is a security problem; it violates a rule written in the repo's instructions. Everything else is a note: recorded, not fixed in this PR.
4. After fixes, the second pass only confirms each blocking finding is closed and looks at the lines the fix touched. It cannot raise findings elsewhere.
5. At most 2 fix rounds. Then the lead stops and hands the user the remaining list. The bar is never lowered to finish, and the cap covers every phase.
6. A note that keeps recurring is turned into a written rule or a lint check, so it is caught during Build next time.

Trade-off the user accepted: capping rounds and narrowing the second pass can let a real problem through. The scenario commands are the safety net for behaviour; the user's own review at merge is the last check.

Sources the rules were taken from: Google's "The Standard of Code Review" (approve when a change improves code health, not when it is perfect); Conventional Comments (blocking versus non-blocking labels); practitioner write-ups on AI review loops, which converge on a severity bar, a round cap of about 3, counting only findings a test can show, and handing off to a person at the cap; and the arXiv paper "Humanize: Judgement Engineering for Agentic Coding", which reports a run reaching 87 rounds because the review phase was exempt from the cap.

How it is built in the MVP: the rules are in the reviewer's and the lead's prompts, and findings are kept in a review log file in the worktree. The PR -> Done gate reads that log and fails while a blocking finding is open. The round cap itself is prompt-only in the MVP; enforcing it in code is a Later task. Findings from agent reviewers on the PR follow these same blocking rules when the PR Babysitter sorts feedback; a comment from the user is treated as a request.

Superseded text: the design's older lifecycle section says review repeats "until clean or the Task lead escalates". These six rules replace that.

Left to the builder: the review log's name and format.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test asserts prompts/reviewer.md and prompts/lead.md between them state all six rules, one marker phrase per rule
- [ ] #2 After Review in a real run, the review log holds exactly one full review for the PR and every finding is labelled blocking or note
- [ ] #3 Every blocking finding in the review log cites a file and line inside the PR diff and one of the four allowed reasons
- [ ] #4 A wish raised in review that is not blocking shows up in backlog task list --plain as a new task and is not fixed in the PR
- [ ] #5 After a fix round, the second-pass entries in the review log refer only to earlier blocking findings or to lines the fix touched
- [ ] #6 On a fixture PR that still has a blocking finding after 2 fix rounds, the lead starts no third round and gives the user the remaining list
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. Rules are in lead.md and reviewer.md; the review gate enforces 'no open blocking finding'. In the first real run the reviewer raised 2 blocking findings with reproductions and 5 notes; one fix round closed both, and the notes became TASK-39 to TASK-43. The round cap itself is still prompt-only (TASK-27).
<!-- SECTION:FINAL_SUMMARY:END -->
