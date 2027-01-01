---
id: TASK-561
title: Merge queue tells the lead when a required check passed only on its second run
status: To Do
assignee: []
created_date: '2026-12-31T04:39:35Z'
labels:
  - lifecycle
  - merge-queue
dependencies:
  - TASK-431.2
references:
  - apps/desktop/electron/merge-queue/merge-queue-owner.ts
  - openspec/specs/merge-queue/spec.md
  - plugins/lifecycle/prompts/lead-backlog.md
  - https://github.com/jkirsteins/pi-gui/pull/334
priority: low
type: enhancement
ordinal: 790000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: a flaky test can stay hidden in the merge queue. When a required check of the queue's head fails, the queue re-runs the failed GitHub Actions run once (gh run rerun <run> --failed in merge-queue-owner.ts). If the second run passes, the queue sends the lead the normal merge message, which does not say that the first run failed. The PR Babysitter wakes only every 10 minutes and can miss the short failure. So nobody learns that a test is flaky, no backlog task is filed for it, and it can fail again in a later task.

The user's decision on 2026-12-17, recorded in TASK-431.2: known flaky tests are always quarantined, and the skip reason names a backlog ticket. TASK-431.2 tells the lead to find or file that task when a worker reports a flaky test. In this path no worker sees one.

Found by reading the code in the review of PR #334 (TASK-431.2). No case is known yet where it caused a real problem. TASK-431.2 left it out because it changes only instructions, not the merge queue.

Proposal, not binding: the queue already records the re-run (rerunHead, rerunJobs). The merge message could name the checks that failed first and passed on the re-run, and the lead then handles them after the merge. Not every such check is a flaky test: a lost runner looks the same, so the lead must look at the failed run's log.

Related tasks: TASK-431.2 (the flaky-test instructions), TASK-529 (wording of the queue's re-run messages).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a required check of the head failed once and passed on the queue's re-run, the task's lead is told which check it was, and the merge is not delayed
<!-- AC:END -->
