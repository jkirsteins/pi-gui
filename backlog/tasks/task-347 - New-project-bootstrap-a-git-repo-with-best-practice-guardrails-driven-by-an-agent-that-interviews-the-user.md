---
id: TASK-347
title: >-
  New project: bootstrap a git repo with best-practice guardrails, driven by an
  agent that interviews the user
status: To Do
assignee: []
created_date: '2026-12-12T11:33:07Z'
labels:
  - desktop
  - ux
  - projects
dependencies: []
references:
  - backlog/tasks/task-54 - Add-folder...-in-the-New-thread-project-picker.md
  - >-
    backlog/tasks/task-59 -
    Discover-git-repositories-under-the-home-folder-and-offer-them-in-the-project-picker.md
  - >-
    backlog/tasks/task-60 -
    Settings-Projects-page-to-manage-projects-and-discovered-repositories.md
  - >-
    backlog/tasks/task-343 -
    Lifecycle-off-status-line-offers-a-Set-up-action-in-any-thread-not-only-before-the-first-run.md
priority: high
type: feature
ordinal: 390000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: starting something new today means leaving the app: make a folder, git init, set up linters, hooks and a .gitignore by hand, then add the folder as a project. Repos started fast often lack guardrails, and problems show up late (for example a 20 MB source file that makes everything slow, committed secrets, or no linting). The user wants a "New project" action, less prominent than "New thread" because it is used less, that hands the whole bootstrap to an agent.

What the user asked for:
- A less prominent button near "New thread" for bootstrapping a new project.
- The user gives: where (a default base folder, remembered between uses), the name, and a description or prompt of what they want to build.
- An agent carries out the bootstrap: git init plus a best-practice environment for the kind of project asked for. Examples: a web project gets git hooks, linters and a hello world structure; an iOS project gets a proper .gitignore, pre-commit hooks, linters, and so on.
- Guardrails so the user cannot create something stupid by accident: for example a warning long before a source file grows large enough to slow tools down.
- The agent interviews the user first to learn their goals, since needs differ (a production-ready service vs a prototype for fast iteration). The user may opt in or out of single items. Every choice explains its tradeoffs and has a recommended option with the reason.
- Follow best practices for agentic repo initialization (for example agent instruction files and checks an agent can run).
- A UX pass comes first: where the button goes in the information hierarchy, where the thread lives before the repo exists, and how it becomes a normal project afterwards.
- Prefer simple solutions that cover the common cases; do not build complicated machinery for long-tail edge cases.

Fits with existing pieces: the New thread project picker and its "Add folder..." entry (TASK-54), repository discovery (TASK-59), a Settings Projects page (TASK-60), the lifecycle setup for projects without OpenSpec (TASK-115, TASK-343; setting up OpenSpec and the lifecycle can be one of the interview's opt-in items), backlog_init, and the question cards with recommended options (TASK-342). The UX pass may split this into subtasks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A UX pass is done first and its outcome agreed with the user and recorded: where the New project entry sits, where its thread lives before the repo exists, and how the folder becomes a normal project
- [ ] #2 A New project entry point exists near New thread and is visually less prominent than it
- [ ] #3 The entry point asks for the location (prefilled with the remembered default base folder), the project name, and a description or prompt
- [ ] #4 The chosen base folder is remembered and prefilled next time
- [ ] #5 A target folder that already exists and is not empty is refused with a clear message, and nothing in it is changed
- [ ] #6 Starting creates the folder, runs git init, adds it as a project, and starts an agent thread there that carries out the bootstrap
- [ ] #7 Before setting anything up, the agent asks about the user's goal (for example prototype or production) and any opt-ins or opt-outs; each question explains the tradeoffs and marks one option as recommended, with the reason
- [ ] #8 The finished repo has, for the stack asked for: a fitting .gitignore, a formatter and linter, a pre-commit hook that runs them, and a hello world that builds or runs, all in a first commit
- [ ] #9 The pre-commit hook warns about or blocks oversized files and likely secrets
- [ ] #10 The agent ends with a short summary of what was set up and how to run the checks, and the checks pass on the first commit
- [ ] #11 End-to-end tests cover the entry point, the remembered base folder, the non-empty folder refusal, and that the bootstrap thread starts inside the new git repository
<!-- AC:END -->
