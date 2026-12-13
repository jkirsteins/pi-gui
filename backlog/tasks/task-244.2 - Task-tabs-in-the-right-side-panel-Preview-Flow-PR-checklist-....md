---
id: TASK-244.2
title: Task tabs in the right side panel (Preview, Flow, PR, checklist, ...)
status: To Do
assignee: []
created_date: '2026-12-08T13:32:11Z'
updated_date: '2026-12-13T17:22:38Z'
labels:
  - desktop
  - ux
  - lifecycle
dependencies: []
references:
  - >-
    backlog/tasks/task-244.3 -
    Move-the-workflow-board-out-of-the-transcript-into-a-Workflow-tab-in-the-right-side-panel.md
  - >-
    backlog/tasks/task-244.4 -
    Intent-tab-in-the-right-side-panel-every-thread-shows-what-it-is-trying-to-achieve.md
  - >-
    backlog/tasks/task-346 -
    Epic-browser-assistant-the-agent-drives-a-visible-browser-logs-in-with-one-time-approved-credentials-and-hands-off-to-the-user-when-needed.md
parent_task_id: TASK-244
priority: medium
type: feature
ordinal: 253000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Subtask of TASK-244. See the parent for the full idea, candidate content and mockup notes.

Add task-related tabs to the existing right side panel (the workbench, apps/desktop/src/features/workbench/), next to the current changes, files and terminal tools. Candidate tabs: Preview (embedded browser to test UI changes), Intent & Flow (lifecycle stages as a diagram with current stage and passed gates), Pull request (link, draft/ready, checks, reviews), Checklist (scenarios or plan steps expected vs done, review findings), Linked tickets, Screenshots and mockups, Agents (the task's worker threads).

Content is not decided. Before building, pick the first tabs and write measurable acceptance criteria here.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The first set of tabs is chosen and each has a measurable acceptance criterion written here
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: The first concrete side-panel task tab is filed as TASK-244.3 (High): move the epic workflow board out of the transcript into a Workflow tab. Whatever tab mechanism TASK-244.3 adds to the workbench should be reused here.

2026-12-12: The Intent half of the "Intent & Flow" tab is filed as TASK-244.4 (High). The Flow half (lifecycle stages as a diagram) stays here.

2026-12-12: The embedded browser ("Preview") tab candidate is now part of the browser assistant epic TASK-346: a visible browser in this panel that the agent drives and the user can take over. Its discovery subtask TASK-346.1 decides the browser and the tab; reuse the tab mechanism from TASK-244.3.

Merged into this task in the 2026-12-13 backlog trim (the merged tasks are archived; their full text follows so nothing is lost):

### TASK-32: GUI panel showing a thread's instructions and loaded files
Why this exists: the user wants to see what a thread was actually told. pi-gui has no screen that shows a thread's system prompt or the instruction files loaded into it. In this setup that matters more than usual, because the lifecycle plugin adds always-on instructions and a role prompt to every run, and pi also loads `AGENTS.md` files from `~/.pi/agent`, the working folder and its parents.

MVP workaround (see the task on always-on instructions): the plugin posts one visible message at the start of each thread naming its role, model, effort, stage and the instruction files in force; the instructions are plain Markdown files in the plugin; and a worker's brief is always visible as the first message of its thread. That shows the names of the files once, at the start. It does not show the text, and it does not update.

What is known:
- pi-gui does not render custom terminal UI from extensions. Only popups, toasts, status text, the thread title and plain-text widget lines work, so a real panel is either a change in the fork's own UI or something else the app supports.
- The plugins-first principle: a fork patch only for what a plugin cannot reach, to keep upstream merges cheap.
- This checkout has examples of pi extensions with desktop views (`examples/desktop-extensions/`), among them a trace view that records the context each model call sent. Whether the panel can be built that way instead of as a patch to the app has not been checked.

Nothing about the panel's design is decided. The design document only records the gap and the workaround.

Open questions:
- Fork UI patch, or an extension with a desktop view?
- What exactly is shown: the full system prompt of the latest run, only the parts added by the plugin, the list of loaded instruction files with their paths, the role, model, effort and stage?
- Does it update on every run (the role prompt and stage can change)?
- Does the visible start message stay once the panel exists?

Acceptance criteria of TASK-32:
- [ ] #1 A Playwright-Electron test opens the panel on a thread and finds its role, model, effort and stage
- [ ] #2 The panel lists the path of every instruction file in force for that thread, including the plugin's always.md and the role prompt
- [ ] #3 The text shown for the plugin's additions equals the text appended to the system prompt in the thread's latest run (checked by a test)
- [ ] #4 After set_stage changes the stage, the panel shows the new stage without an app restart
- [ ] #5 pnpm check exits 0
<!-- SECTION:NOTES:END -->
