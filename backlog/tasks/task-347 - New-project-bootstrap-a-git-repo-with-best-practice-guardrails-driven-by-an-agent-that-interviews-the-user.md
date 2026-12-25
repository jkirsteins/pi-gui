---
id: TASK-347
title: >-
  New project: bootstrap a git repo with best-practice guardrails, driven by an
  agent that interviews the user
status: Done
assignee: []
created_date: '2026-12-12T11:33:07Z'
updated_date: '2026-12-24T23:18:46Z'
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
  - >-
    backlog/tasks/task-344 -
    Add-an-MCP-server-from-just-a-name-or-a-URL-a-cheap-model-works-out-the-setup-no-config-fields.md
  - backlog/tasks/task-25 - Limits-on-what-agents-may-do-without-asking.md
documentation:
  - >-
    backlog/docs/doc-3 -
    New-project-UX-entry-points-bootstrap-thread-and-form-TASK-347.1.md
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
- [x] #1 A UX pass is done first and its outcome agreed with the user and recorded: where the New project entry sits, where its thread lives before the repo exists, and how the folder becomes a normal project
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
- [ ] #12 The bootstrap thread can use the user's MCP servers (bundled and user-added), so setup steps such as generating an app icon through OpenRouter, or buying a domain and pointing it at Vercel, can be part of the initial setup
- [ ] #13 Any bootstrap step that spends money or changes an external account (for example buying a domain or changing DNS) is shown to the user with its cost and effect, and runs only after the user approves it
- [ ] #14 A paired phone can start a New project the same way: location (prefilled with the remembered base folder), name and description; the desktop creates the repo and starts the bootstrap thread, and the phone opens that thread
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: User asked that bootstrap threads have access to MCP servers, so the initial setup can go beyond local files. Examples from the user: an iOS project that generates its app icon with OpenRouter; a web project that buys a domain through a Namecheap MCP server and configures it on Vercel. The interview should offer such steps as opt-ins where they fit the goal, with tradeoffs and a recommendation like any other choice. Spending money and changing external accounts needs the user's explicit approval (see TASK-25, limits on what agents may do without asking). A server the user lacks (for example Namecheap) can be added on the spot through TASK-344 (add an MCP server from just a name or URL).

2026-12-23: User asked that New project also works from the phone app, registering the new repo in pi-gui so it shows on both desktop and phone. Run as an epic, split into subtasks TASK-347.1 (UX pass), TASK-347.2 (desktop entry point and repo creation), TASK-347.3 (bootstrap agent and guardrails), TASK-347.4 (phone). Related tasks: TASK-360.11 (start a new thread from the phone, Done), TASK-360 (iOS companion epic).
2026-12-23: The UX pass (TASK-347.1) is agreed and recorded in backlog doc-3, with mockups. Subtasks TASK-347.2, .3 and .4 follow it.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered as an epic workflow in four subtasks, all merged: TASK-347.1 UX pass (PR #232, recorded in doc-3), TASK-347.2 desktop New project that creates the folder and git repo, registers the project and starts the bootstrap thread (PR #239), TASK-347.3 bootstrap agent with interview, shipped guardrail hook, hello world and first commit (PR #244), TASK-347.4 New project from the iOS app (PR #245). One accepted risk, chosen by the user: a rare timing case in which a failed create can remove an empty parent folder that another program made at the same moment.
<!-- SECTION:FINAL_SUMMARY:END -->
