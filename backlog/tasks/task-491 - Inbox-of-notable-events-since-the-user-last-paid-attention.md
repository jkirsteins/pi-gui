---
id: TASK-491
title: Inbox of notable events since the user last paid attention
status: To Do
assignee: []
created_date: '2026-12-26T08:31:11Z'
labels:
  - lead-decisions
  - notifications
dependencies: []
priority: medium
type: feature
ordinal: 680000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
With autonomous lead decisions (PR #256), tasks can be decided, merged and archived with no user input. The user needs one place that lists what happened while they were away, so they can catch up without opening every thread.

Open design questions to settle in discuss: which events count (merges, autonomous decisions, failures, tasks closed or archived, epic progress); what "since you last looked" means across the desktop and the phone; how items are marked seen or cleared; whether it lives on the desktop, the phone or both.

Split out on 2026-12-26 from the task that adds merge notifications (the user chose to ship the merge push first). Related tasks: TASK-438 (decision entries), TASK-437.4 (closed leads archived automatically).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The user can open one list of notable events that happened since they last looked, and each item opens its thread
<!-- AC:END -->
