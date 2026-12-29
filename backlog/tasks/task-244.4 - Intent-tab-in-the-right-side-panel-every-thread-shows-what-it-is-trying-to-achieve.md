---
id: TASK-244.4
title: >-
  Intent tab in the right side panel: every thread shows what it is trying to
  achieve
status: Done
assignee: []
created_date: '2026-12-12T11:19:02Z'
updated_date: '2026-12-24T13:52:54Z'
labels:
  - desktop
  - ux
  - lifecycle
dependencies:
  - TASK-305.12
references:
  - >-
    backlog/tasks/task-305.12 -
    Discuss-ends-with-Heres-my-understanding-of-what-you-want-and-high-level-validation-steps-confirmed-by-the-user-before-design.md
  - >-
    backlog/tasks/task-344 -
    Add-an-MCP-server-from-just-a-name-or-a-URL-a-cheap-model-works-out-the-setup-no-config-fields.md
  - >-
    backlog/tasks/task-244.3 -
    Move-the-workflow-board-out-of-the-transcript-into-a-Workflow-tab-in-the-right-side-panel.md
parent_task_id: TASK-244
priority: high
type: feature
ordinal: 386000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: while working in a thread, the goal is buried somewhere up in the transcript. The user wants the Intent, meaning what the thread is trying to achieve, visible at all times, for example in the right side panel. The user chose to have it in every thread, not only in lifecycle threads.

Where the Intent comes from:
- Lifecycle threads: the confirmed "Here's my understanding of what you want" summary, with its Mermaid diagram, from TASK-305.12. It is shared by the task lead and every worker thread of that task. Before it is confirmed, the tab says the intent is not confirmed yet.
- Every other thread: a short intent written by a cheap model from the conversation, and kept up to date when the goal changes. Ideally it uses the same user-chosen cheap model as TASK-344, so there is one cheap-model setting, not two.

Context: TASK-244's mockup notes already list an "Intent & Flow" tab in the right side panel (the workbench). This is that tab's Intent half; the Flow half (lifecycle stages as a diagram) stays in TASK-244.2. TASK-244.3 adds the Workflow tab to the same panel, so both should use the same tab mechanism.

Related: TASK-305.12 (source of the confirmed summary), TASK-344 (user-chosen cheap model), TASK-244.1 (floating task summary popover, which could show a one-line version), TASK-244.2, TASK-244.3.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every thread has an Intent tab in the right side panel that shows what the thread is trying to achieve
- [ ] #2 In a lifecycle thread, the tab shows the confirmed understanding summary with its diagram, the same in the task lead and in every worker thread of that task
- [ ] #3 A plain thread, or a lifecycle thread before the summary is confirmed, shows the thread's first user message; a lifecycle thread marks it as not confirmed yet
- [ ] #4 A new thread with no messages yet shows an empty-state line, not an error
- [ ] #5 The iPhone app's thread screen has a button that opens the side panel content, showing the same Intent
- [ ] #6 End-to-end tests cover a lifecycle thread with a confirmed summary, a plain thread and the phone view
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-23T10:34:01Z

---

Plan change agreed with the user (2026-12-23): plain threads show the first user message; the cheap-model intent is dropped, not deferred. Scope extended with an iPhone button that opens the side panel content (Intent only for now). OpenSpec change: thread-intent-tab.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #227: https://github.com/jkirsteins/pi-gui/pull/227
<!-- SECTION:FINAL_SUMMARY:END -->
