---
id: TASK-95
title: Declare this repository's own worktree setup command
status: To Do
assignee: []
created_date: '2026-12-06T15:22:38Z'
labels:
  - fork
  - worktrees
  - lifecycle
dependencies:
  - TASK-94
references:
  - package.json
  - .npmrc
  - pnpm-workspace.yaml
  - .agents/skills/verify-pi-gui/SKILL.md
  - scripts/cloud/setup.sh
priority: medium
type: chore
ordinal: 96000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: pi-gui itself is the repository where this problem was first noticed. Every lifecycle task runs in a fresh worktree under ~/Library/Application Support/pi/worktrees/pi-gui/, and each one starts with no node_modules. Once TASK-94 exists, this repo should declare its own setup so leads, implementers and verifiers start in a worktree that can run checks straight away.

What the worktree needs, measured 2026-12-06 with a warm pnpm store:
- `pnpm install --frozen-lockfile --prefer-offline`: 7.7s. Electron and the native modules allowed in pnpm-workspace.yaml (onlyBuiltDependencies) came from local caches.
- `pnpm build:shared`: 6.2s. typecheck, lint and test all run it first anyway, but having it built up front means the first check an agent runs doesn't fail or wait on it.
- .npmrc sets node-linker=hoisted (commit cf9b5b66, "electron-builder compat"), so each worktree gets a physical node_modules.

scripts/cloud/setup.sh is not a fit. It sets up a whole Claude cloud machine (apt packages, Node, pnpm) as root, while this task is about per-worktree setup on a machine that already has the tools.

The verify-pi-gui skill tells agents to run `pnpm install --frozen-lockfile` themselves. Once setup is automatic, that line should say setup already ran, and what to do if it failed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The repository contains the TASK-94 setup config, and its command installs dependencies with the frozen lockfile and builds the shared packages
- [ ] #2 In a worktree pi-gui creates from this repository, once setup has finished, pnpm typecheck and pnpm test:guards exit 0 without any manual install step
- [ ] #3 With a warm pnpm store, setup in a new worktree of this repository finishes in under 60 seconds on the developer's Mac (time recorded in the task notes; 14s measured on 2026-12-06 before the change)
- [ ] #4 The verify-pi-gui skill and any lifecycle role prompt that tells agents to install dependencies say that setup already ran and how to rerun it if it failed
<!-- AC:END -->
