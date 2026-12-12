---
id: TASK-215
title: Share one headless Chrome between threads with a per-thread browser context
status: In Progress
assignee: []
created_date: '2026-12-07T12:39:17Z'
updated_date: '2026-12-12T14:27:46Z'
labels:
  - mcp
  - performance
dependencies:
  - TASK-214
references:
  - >-
    backlog/tasks/task-346 -
    Epic-browser-assistant-the-agent-drives-a-visible-browser-logs-in-with-one-time-approved-credentials-and-hands-off-to-the-user-when-needed.md
parent_task_id: TASK-281
priority: low
type: spike
ordinal: 223000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: after TASK-214, pi-gui runs one chrome-devtools-mcp copy (with its own headless Chrome) per thread that used the browser in the last idle window. Measured: one copy with Chrome and one page is 8 processes, about 1 GB summed RSS (overstated by shared memory). If many threads browse at once, that adds up.

Idea (option B from the TASK-147 / TASK-214 design discussion, 2026-12-07): one shared Chrome, with a pi-gui proxy (for example over CDP) that gives each thread its own browser context and hides every other context from it, so memory stays nearly flat. Chosen against for now because it is a large, fragile build and was not spiked. chrome-devtools-mcp itself cannot isolate clients in one process: stdio only (one client), one selected page per process, and list_pages lists every page of its browser; new_page's isolatedContext is chosen by the model and does not hide other pages.

Start with a spike: prove that a thread can neither see nor act on another thread's pages, and measure the memory saved against TASK-214's per-thread copies. Only build it if the saving is worth the complexity.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A spike shows whether one Chrome can serve several threads with no thread able to list, read or act on another thread's pages
- [ ] #2 The spike measures memory for N browsing threads against TASK-214's one-copy-per-thread approach and records the result
- [ ] #3 A recommendation to build or drop the approach is recorded in this task
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: The browser assistant epic TASK-346 needs a visible, per-task browser with logged-in sessions that are wiped afterwards. Its discovery TASK-346.1 should weigh this shared-Chrome idea, since per-thread isolation matters even more once credentials are involved.

2026-12-12: Picked up by the TASK-281 epic workflow as a Plan task (spike). Plan file lives in the task worktree at .pi/task/plan.md. Expected to end as completed with results and a build-or-drop recommendation recorded here.
<!-- SECTION:NOTES:END -->
