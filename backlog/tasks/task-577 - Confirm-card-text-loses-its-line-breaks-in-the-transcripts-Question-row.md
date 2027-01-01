---
id: TASK-577
title: Confirm card text loses its line breaks in the transcript's Question row
status: To Do
assignee: []
created_date: '2027-01-01T06:33:04Z'
labels: []
dependencies: []
priority: low
type: bug
ordinal: 823000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: the text of a confirm card shows in the transcript's Question row as one paragraph, for example "Model: ... Effort: ... Task: ...". Its single line breaks are lost. Since pull request #341 (OpenSpec change helper-thread-model-effort) the card for a helper holds the helper's whole prompt, so a long prompt becomes one long block that is hard to read before answering.

Found by the designer and implementer of #341, and seen in a screenshot of the real Electron app.

Where: the helper card and the switch_worker_model card in plugins/lifecycle/extensions/lifecycle.ts join their lines with single line breaks. Likely cause, not checked: the Question row renders the text as markdown, where a single line break is a space. The switch_worker_model card was not checked on screen.

Proposal, not binding: keep the line breaks of confirm text in the shared row, not per card. The card's text is also compared when a saved answer is replayed after a restart, so a change to the text itself must keep the whole prompt in it.

Out of scope: how long prompts are shortened or folded.

Related tasks: TASK-417 (question content inline in the transcript), TASK-530 (transcript boxes).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A confirm card whose text has several lines shows each on its own line in the transcript
<!-- AC:END -->
