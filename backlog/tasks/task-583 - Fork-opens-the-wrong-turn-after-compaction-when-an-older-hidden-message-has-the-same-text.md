---
id: TASK-583
title: >-
  Fork opens the wrong turn after compaction when an older hidden message has
  the same text
status: To Do
assignee: []
created_date: '2027-01-01T09:27:00Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/346
priority: low
type: bug
ordinal: 835000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Problem
Forking from a message can open the wrong place in a thread. It happens when the thread was compacted and an older message, now hidden by the compaction, has the same text as the one the user picked, for example "Yes.". The fork then starts from the older message, with the old question.

The user did not report this. It was found in the review of PR #346 (OpenSpec change answer-before-any-card, 2027-01-01) and is older than that change: the designer reproduced it with ordinary assistant messages on unmodified code.

## Where
`findBranchEntryForRenderedMessageIndex` and `forkSession` in `packages/pi-sdk-driver/src/session-supervisor.ts`. Fork finds its source by counting drawn messages and matching their text with the saved entries. After a compaction the text match can pick a hidden entry instead of the visible one.

## How to reproduce
1. In a thread, get the answer "Yes." to one question.
2. Compact the thread, so that this turn is hidden.
3. Ask another question and get "Yes." again.
4. Fork from the visible "Yes.". The fork opens with the old question and the old "Yes.".

PR #346 adds the tool `answer_user`, whose answers show as normal messages and have the same bug. A fix should cover both.

Related tasks: none found.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In a compacted thread, a fork from a visible message opens at that message, also when an older hidden message has the same text
<!-- AC:END -->
