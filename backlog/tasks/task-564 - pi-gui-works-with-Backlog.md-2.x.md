---
id: TASK-564
title: pi-gui works with Backlog.md 2.x
status: To Do
assignee: []
created_date: '2026-12-31T10:54:03Z'
labels:
  - backlog
  - dependencies
dependencies: []
references:
  - https://raw.githubusercontent.com/MrLesk/Backlog.md/main/MIGRATING-TO-2.0.md
priority: medium
type: task
ordinal: 803000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: pi-gui bundles Backlog.md 1.57.4 (apps/desktop/bundled-tools/package.json). Backlog.md 2.0 (December 2026) removed its MCP server, which pi-gui's agents use for every backlog change. pi-gui cannot take any later Backlog.md version. Nothing is broken today, because the version is pinned. A user whose own `backlog` on PATH is 2.x could hit it when the bundled tools are missing (bundled-tools.ts falls back to PATH; read in the code, not tested).

Found by the Rust feasibility study (TASK-442.1) on 2026-12-31. Tested with 2.1.1, one run each:
- `backlog mcp start` exits 1: "The Backlog.md MCP server is no longer supported."
- `backlog init --integration-mode none` fails: unknown option. The backlog_init tool uses it (plugins/lifecycle/src/backlog.ts, setUpBacklog).
- `task list --json` returns schemaVersion 3. The app accepts only 1 (BACKLOG_SCHEMA_VERSION in contracts/backlog.ts). The backlog viewer and the epic planner use it.

Not checked: whether the 2.x JSON has every field the app's parser needs.

Proposal, not binding: pi-gui owns the task tools its agents see, and calls the Backlog.md command line behind them. The study estimates 3 to 6 days of agent work. The study's report compares this with a swappable task tracker.

Related tasks: TASK-442.1
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With the bundled Backlog.md at 2.x, agents read, create and edit tasks, a new project's backlog can be created, and the backlog viewer and epic workflows work
<!-- AC:END -->
