---
id: TASK-61
title: Question cards above the composer, waiting mark, and the ask_user tool
status: Done
assignee: []
created_date: '2026-12-06T10:22:30Z'
updated_date: '2026-12-06T10:43:09Z'
labels: []
dependencies: []
ordinal: 61000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A confirmation or choice from an agent or extension was a modal over the whole thread: the design being approved could not be read, and switching threads cancelled the question. Now a question (confirm or select) is a card above the thread's message box, stays open until answered, marks its thread as waiting in the sidebar (amber dot), and can be answered by typing a reply (the question closes and the reply steers the running turn). A message from another agent never closes a question, and Stop closes it. Text prompts (input, editor) stay modal. The lifecycle plugin gained an ask_user tool (a question with 2 to 4 options; refused for workers) with a prompt for leads and ordinary threads, and the design approval request now lists what changes and every scenario with its check. Spec: openspec/specs/user-questions and one requirement added to design-gate. Pull request 7. Known limits: a question open at quit is lost with its run; the waiting mark is only on the thread's own row, so a waiting child under a collapsed parent is not visible; nothing announces a new question to a screen reader. Also fixed: the sidebar stage pill was invisible in the light theme.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A confirm or select prompt is a card above the composer, not a modal
- [x] #2 A question survives switching threads and its thread shows a waiting mark
- [x] #3 A typed reply closes the question and reaches the running turn
- [x] #4 ask_user validates its input and reports the answer
- [x] #5 The design approval request lists what changes and every scenario with its check
<!-- AC:END -->
