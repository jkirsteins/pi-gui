---
id: TASK-412
title: Agents answer the user's question before putting a new question card to them
status: In Progress
assignee: []
created_date: '2026-12-16T09:40:53Z'
updated_date: '2026-12-16T09:42:11Z'
labels:
  - lifecycle
dependencies: []
priority: high
type: bug
ordinal: 503000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
## Why
In the "Reviewer finished, lead idle" thread (2026-12-16), a task lead put a decision card to the user. The user closed it and typed a question: "What is the cost from the noise to lead?". The lead measured the token cost, did not tell the user the numbers, and in the same turn opened a new decision card ("Where should the root-cause fix live?"). The user had to close that card too and write "Don't present options to me before answering my question about the costs". Only then did the lead answer. It also falsely claimed the card had covered an answer it never wrote.

Cause: the ask_user instructions (plugins/lifecycle/prompts/ask.md) and the text sent back when a card is closed (answerText in plugins/lifecycle/src/ask.ts) never say "answer the user's question in plain text and end your turn before asking the next decision".

## Decisions (from the user)
- Fix with a prompt rule plus a hard block, not a prompt rule alone.
- Hard block: in a turn that started from the user's reply after they closed a card, ask_user is refused. The refusal tells the agent to answer in plain text and end its turn. It may ask again in its next turn.
- Not triggered by a picked option or an answer on the card itself, or by messages from worker threads or the epic workflow.
- Card look, option and typed-reply sending, and other ask_user rules are unchanged.

OpenSpec change: answer-before-reasking.

Related tasks: TASK-61 (question cards and the ask_user tool), TASK-342 (cards above the composer: options and typed text).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 ask.md tells agents to answer a user's question in plain text and end the turn before putting the next decision to them
- [ ] #2 The text the agent gets when the user closes a card says the same
- [ ] #3 ask_user is refused in a turn that started from the user's reply after they closed a card, with a message telling the agent to answer in plain text and end its turn
- [ ] #4 ask_user works again in the following turn; a picked option, an answer on the card, or a worker or workflow message does not trigger the block
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: answer-before-reasking (lead thread: Answer before re-asking).
<!-- SECTION:NOTES:END -->
