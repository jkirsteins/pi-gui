---
id: TASK-32
title: GUI panel showing a thread's instructions and loaded files
status: To Do
assignee: []
created_date: '2026-12-05T18:05:54Z'
updated_date: '2026-12-13T17:22:40Z'
labels:
  - fork
  - ux
milestone: m-1
dependencies:
  - TASK-10
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
priority: medium
type: feature
ordinal: 32000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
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
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A Playwright-Electron test opens the panel on a thread and finds its role, model, effort and stage
- [ ] #2 The panel lists the path of every instruction file in force for that thread, including the plugin's always.md and the role prompt
- [ ] #3 The text shown for the plugin's additions equals the text appended to the system prompt in the thread's latest run (checked by a test)
- [ ] #4 After set_stage changes the stage, the panel shows the new stage without an app restart
- [ ] #5 pnpm check exits 0
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:22:40Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-244.2, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
