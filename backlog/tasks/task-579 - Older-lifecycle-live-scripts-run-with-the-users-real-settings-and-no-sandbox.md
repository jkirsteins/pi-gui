---
id: TASK-579
title: Older lifecycle live scripts run with the user's real settings and no sandbox
status: To Do
assignee: []
created_date: '2027-01-01T06:59:33Z'
labels:
  - lifecycle
  - test
dependencies: []
priority: low
type: bug
ordinal: 831000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: the hand-run scripts in `plugins/lifecycle/test/live/` start the real lead model with real tools. Six of them (`ask-reason`, `check-retries`, `epic-finish`, `put-to-user`, `review-finish`, `task-state-cache`) set no own pi folder, Git configuration or sandbox. So a run can load the user's pi and Claude settings and hooks, run the user's Git hooks, reach the network and write outside its temp folder. No harm is known. This was found by a text search of the scripts; they were not run.

Found by: the review of PR #344 (OpenSpec change `try-first-prototypes`), findings 7 and 8. The reviewer showed the Git hook case on `try-first.live.mjs` with a throwaway HOME and `core.hooksPath`. That pull request fixes only its own script.

Proposal: reuse what `try-first.live.mjs` does after PR #344 is merged: an empty Git configuration, an own pi folder per run, Claude Code settings and hooks off, the agent's bash in the macOS sandbox (no network, writes only in the run's folder), and pi's write and edit tools blocked outside that folder. Known limit there: the Claude sign-in, `~/.claude.json` and the transcripts in `~/.claude/projects` stay shared, because a temporary Claude folder gives "Not logged in".

Related tasks: TASK-532 (edits two of the same scripts), TASK-262.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A run of each of the six scripts does not load the user's pi settings, Claude Code settings or hooks, or Git configuration
- [ ] #2 The agent in each script cannot reach the network from its shell or write outside the run's folder
- [ ] #3 Each script still runs to its end with the user's Claude sign-in
<!-- AC:END -->
