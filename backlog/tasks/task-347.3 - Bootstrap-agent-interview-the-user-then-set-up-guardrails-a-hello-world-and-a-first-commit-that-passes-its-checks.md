---
id: TASK-347.3
title: >-
  Bootstrap agent: interview the user, then set up guardrails, a hello world and
  a first commit that passes its checks
status: Done
assignee: []
created_date: '2026-12-23T19:55:29Z'
updated_date: '2026-12-24T20:52:56Z'
labels:
  - desktop
  - projects
  - agents
dependencies:
  - TASK-347.1
  - TASK-347.2
parent_task_id: TASK-347
priority: high
type: feature
ordinal: 615000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Part of TASK-347 (read its description, acceptance criteria and notes first). The user wants to start a brand new project from pi-gui, on the desktop and on the paired phone: pi-gui makes the folder, runs git init, registers it as a project (so it shows on desktop and phone), and starts an agent thread there that bootstraps the repo with best-practice guardrails after interviewing the user. Prefer simple solutions for the common cases.

Why: fast-started repos often miss guardrails, and problems show up late (a 20 MB source file that slows every tool, committed secrets, no linting). The agent started by TASK-347.2 does the setup so the user gets a healthy repo from the first commit. It covers TASK-347 criteria 7 to 10, 12 and 13.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Before setting anything up, the agent asks about the user's goal (for example prototype or production) and opt-ins or opt-outs; each question explains the tradeoffs and marks one option as recommended, with the reason
- [x] #2 The finished repo has, for the stack asked for: a fitting .gitignore, a formatter and linter, a pre-commit hook that runs them, agent instruction files, and a hello world that builds or runs, all in a first commit
- [x] #3 The pre-commit hook warns about or blocks oversized files and likely secrets
- [x] #4 The agent ends with a short summary of what was set up and how to run the checks, and the checks pass on the first commit
- [x] #5 The bootstrap thread can use the user's MCP servers (bundled and user-added) for opt-in setup steps such as generating an app icon
- [x] #6 Any step that spends money or changes an external account is shown with its cost and effect and runs only after the user approves it
- [x] #7 Setting up OpenSpec, the task lifecycle and a backlog is offered as an opt-in item
- [x] #8 Tests cover the guardrail hook (oversized file and likely secret are caught) and that the bootstrap thread receives its instructions
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Follow the agreed UX in backlog doc-3 (New project UX: entry points, bootstrap thread and form).

OpenSpec change: bootstrap-agent
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PR #244 merged (change bootstrap-agent, archived into openspec/specs/project-bootstrap). New built-in 'New project bootstrap' appends hidden bootstrap instructions to threads started by New project (app flag pi-gui-bootstrap, survives restart): interview with recommended options, OpenSpec/lifecycle/backlog opt-in, gitignore, formatter, linter, pre-commit hook, agent files, hello world, first commit with passing checks, closing summary, approval for money or external-account steps, MCP servers usable. Bundled apps/desktop/resources/bootstrap/guardrails.sh blocks files over 1 MB (warns from 500 KB), likely secrets (by blob id, so non-ASCII names and type changes are covered), and runs gitleaks when installed. Follow-up: TASK-477.
<!-- SECTION:FINAL_SUMMARY:END -->
