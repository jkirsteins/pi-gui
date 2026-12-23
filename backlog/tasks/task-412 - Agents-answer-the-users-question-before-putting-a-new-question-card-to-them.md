---
id: TASK-412
title: Agents answer the user's question before putting a new question card to them
status: Done
assignee: []
created_date: '2026-12-16T09:40:53Z'
updated_date: '2026-12-17T04:17:48Z'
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
- [x] #1 Every reply to a card (ticked option, text on the card, or text typed after closing it) is handled the same way; dismissing with no text is not a reply
- [x] #2 After a reply, ask_user in the same run is refused unless it carries the agent's answer to that reply; answering in plain text and ending the turn stays allowed
- [x] #3 The answer is shown as the first section of the new card's content, ahead of the context
- [x] #4 ask.md and the text the agent gets back after a reply tell it to answer what the user said before asking the next decision
- [x] #5 Worker thread, extension and epic workflow messages do not count as a user reply
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: answer-before-reasking (lead thread: Answer before re-asking).

Design changed by the user: no hard block. Every card reply goes through one path; back-to-back cards are allowed when the next card carries the answer to the user's reply, shown first. Related: TASK-417 (card content inline in the transcript).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR #174 (merge commit 23c26d07). OpenSpec change answer-before-reasking archived into openspec/specs/user-questions.

What changed: every reply to a question card goes through one path: a ticked option, text typed on the card, or text typed after closing it. After a reply, ask_user refuses a new card unless it carries answer_to_reply. That answer is shown first on the card, under "Answer to your reply". The agent can still answer in plain text and end its turn instead. Worker thread, extension and epic workflow messages are not replies, and workflow lead threads skip the rule. ask.md and the answerText reply forms tell the agent to answer first. No renderer change, and card replies are sent as before.

Verification: all 6 scenario checks pass. The 447 lifecycle plugin tests pass on the code after merging jk. Review round 1 found 5 checks that missed mutations; they were made stronger, and each now fails on its mutation.

Accepted risks: no end-to-end Electron test (the harness replays the event order read from the code), and the pending state lives in memory only, so it is lost on a runtime restart.
<!-- SECTION:FINAL_SUMMARY:END -->
