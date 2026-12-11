---
id: TASK-305.5
title: Amendment card message shows the text of added scenarios
status: To Do
assignee: []
created_date: '2026-12-11T13:18:04Z'
labels:
  - lifecycle
  - approval-card
dependencies: []
parent_task_id: TASK-305
priority: low
type: enhancement
ordinal: 349000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE on PR #88 (TASK-305.1), `plugins/lifecycle/extensions/lifecycle.ts:1238`. The `amend_contract` card's message names each added scenario but not its text. In the app the Changes tab shows the full text, but the epic workflow board shows only the card message, so a user approving from the board cannot read what was added. The message is built by TASK-297's `changesMarkdown`; include the added scenario's text (and its Verified by line) in the message, or have the board render the tab.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An amendment card answered from the workflow board shows the full text of each added scenario
<!-- AC:END -->
