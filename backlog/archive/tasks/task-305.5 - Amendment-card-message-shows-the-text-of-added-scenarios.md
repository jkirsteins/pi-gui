---
id: TASK-305.5
title: Amendment card message shows the text of added scenarios
status: To Do
assignee: []
created_date: '2026-12-11T13:18:04Z'
updated_date: '2026-12-13T17:39:36Z'
labels:
  - lifecycle
  - approval-card
dependencies: []
references:
  - >-
    backlog/tasks/task-305.13 -
    Approval-card-change-view-rendered-text-with-word-level-changes-instead-of-a-raw-markdown-line-diff.md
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: TASK-305.13 (High) replaces the raw markdown line diff in the card's Changes tab with rendered text and word-level changes. If the workflow board shows the added scenario text, use the same rendering there.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:39:36Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
