---
id: TASK-96
title: Copy listed gitignored files from the primary checkout into new worktrees
status: To Do
assignee: []
created_date: '2026-12-06T15:22:38Z'
updated_date: '2026-12-06T15:27:59Z'
labels:
  - fork
  - desktop
  - worktrees
dependencies:
  - TASK-94
references:
  - apps/desktop/electron/platform/worktrees/worktree-manager.ts
priority: low
type: feature
ordinal: 97000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: some files a project needs are gitignored on purpose and cannot be recreated by an install command: .env files with local secrets, local config overrides, certificates for a local dev server. A new worktree lacks them, so the app or tests fail in ways that look like code bugs. TASK-94 passes the primary checkout's path to the setup command, so a setup script can copy them by hand. A declared list is simpler and harder to get wrong. As recalled on 2026-12-06 (unverified), Claude Code's .worktreeinclude and Conductor setup scripts that copy .env from the root both handle this.

Scope: only files and folders the project lists. Copying large generated folders such as node_modules, .venv or target is deliberately not the default. Python virtualenvs break when moved (absolute paths in scripts), and a copied dependency folder is stale when the new branch's lockfile differs. Those are better rebuilt by the setup command.

Open question for design: whether the list goes in the TASK-94 config file or in a separate file in .gitignore syntax, and whether copying happens before or after the setup command (before lets the setup command read .env).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Files and folders matching the declared list are copied from the primary checkout into a new worktree before its setup command runs (test in a temp repo with a gitignored .env)
- [ ] #2 Paths that git tracks are never overwritten, even if the list matches them (test)
- [ ] #3 A listed path missing from the primary checkout is skipped and noted in the setup log, and worktree creation still succeeds (test)
- [ ] #4 A list entry that resolves outside the primary checkout (for example ../secret or an absolute path) is rejected and nothing is copied for it (test)
- [ ] #5 With no list declared, nothing is copied (test)
- [ ] #6 On APFS the copy uses copy-on-write cloning, so a large listed folder does not double disk use (test or measurement recorded in the task notes)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-06: archived as speculative at the user's choice. The core worktree setup is TASK-94, TASK-95 and TASK-98. No project in use today needs gitignored files copied; restore this task if one does. Measured the same day: cloning the primary checkout's node_modules (60,656 files) with cp -c took 16.6s against 7.7s for pnpm install, so copying dependency folders gains no speed.
<!-- SECTION:NOTES:END -->
