---
id: TASK-95
title: Tell agents in AGENTS.md to install dependencies first in a new worktree
status: To Do
assignee: []
created_date: '2026-12-06T15:22:38Z'
updated_date: '2026-12-06T15:42:33Z'
labels:
  - fork
  - worktrees
  - docs
dependencies: []
references:
  - AGENTS.md
  - .agents/skills/verify-pi-gui/SKILL.md
  - docs/ci-baseline.md
priority: low
type: chore
ordinal: 96000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: every pi-gui worktree starts without node_modules, and agents only find out when a check fails. A session-log survey on 2026-12-06 covered all 58 agent threads in that day's 18 pi-gui worktrees. 20 threads ran pnpm install on their own (a real install took about 11s; the 3 calls over 30s were installs chained with tests). 8 threads hit "Cannot find module" or ERR_MODULE_NOT_FOUND first and lost a turn or so before installing. No thread skipped its checks because dependencies were missing.

That cost is too small for a generic worktree-setup feature. A project-declared setup command, a status UI and lockfile suggestions were backlogged and archived the same day as TASK-94, TASK-98, TASK-96, TASK-97 and TASK-99; read them if the cost grows. One line telling agents to install first removes the detours.

The line goes in this repository's root AGENTS.md, not in plugins/lifecycle/prompts. The lifecycle prompts are loaded for every repository the user opens, many of which do not use Node, while AGENTS.md is read by every agent working in this repository. CLAUDE.md is a symlink to AGENTS.md, so it updates with it.

Measured setup cost with a warm pnpm store: pnpm install --frozen-lockfile --prefer-offline 7.7s, pnpm build:shared 6.2s. The repo scripts typecheck, lint and test already run build:shared themselves, so the line only needs the install.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Root AGENTS.md tells agents that a new worktree has no node_modules and to run pnpm install --frozen-lockfile --prefer-offline before any check; grep -n 'pnpm install --frozen-lockfile --prefer-offline' AGENTS.md prints a match
- [ ] #2 CLAUDE.md is still a symlink to AGENTS.md (test -L CLAUDE.md exits 0)
- [ ] #3 No file under plugins/lifecycle/prompts names pnpm (grep -rn pnpm plugins/lifecycle/prompts prints nothing)
- [ ] #4 pnpm format:check passes with the change
<!-- AC:END -->
