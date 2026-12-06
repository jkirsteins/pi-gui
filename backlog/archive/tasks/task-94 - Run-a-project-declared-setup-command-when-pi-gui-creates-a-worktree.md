---
id: TASK-94
title: Run a project-declared setup command when pi-gui creates a worktree
status: To Do
assignee: []
created_date: '2026-12-06T15:21:51Z'
updated_date: '2026-12-06T15:42:22Z'
labels:
  - fork
  - desktop
  - worktrees
dependencies: []
references:
  - apps/desktop/electron/platform/worktrees/worktree-manager.ts
  - apps/desktop/electron/workspace/app-store-worktree.ts
  - apps/desktop/tests/unit/worktree-manager.spec.ts
  - .npmrc
priority: medium
type: feature
ordinal: 94000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: a new pi-gui worktree is a bare `git worktree add`. GitWorktreeManager.createWorktree (apps/desktop/electron/platform/worktrees/worktree-manager.ts) runs git and records the catalog entry, and nothing else. Anything gitignored that the project needs to build or test (node_modules, a Python venv, generated code, built workspace packages) is missing. Agents then open with "This worktree has no node_modules", spend turns working out how to install, and sometimes skip running checks. That friction costs more than the install time itself.

Measured on 2026-12-06 in this repo (macOS, warm pnpm store at ~/Library/pnpm/store/v10, a `git archive HEAD` copy of the tree):
- `pnpm install --frozen-lockfile --prefer-offline`: 7.7s, 906 packages reused from the store, 0 downloaded. The Electron binary came from the local Electron cache.
- `pnpm build:shared` (needed before typecheck and tests): 6.2s.
- node_modules is 1.3 GB per worktree because .npmrc sets node-linker=hoisted. On APFS pnpm clones files copy-on-write, so the real extra disk use is much lower.
- With an empty pnpm store (new machine, cleared store) the install downloads everything and takes minutes.

The fix must work for any language, because pi-gui opens arbitrary projects and many do not use Node. Hard-coding pnpm or guessing from lockfiles is out of scope here (lockfile suggestions are a separate, later task).

Prior art, recalled from memory on 2026-12-06 with no web access, so check the exact file names before relying on them. Agent tools that use worktrees have converged on the same shape: a setup command checked into the repository, run after the worktree is created, with the original checkout's path passed in an environment variable.
- Conductor: conductor.json with setup, run and archive scripts.
- Cursor parallel agents: .cursor/worktrees.json with setup-worktree commands, plus separate Unix and Windows variants.
- Claude Code: .worktreeinclude lists ignored files to copy into new worktrees.
- Codex cloud, Dev Containers (onCreateCommand, postCreateCommand), Gitpod (init vs command): setup scripts whose results are snapshotted (saved after setup and reused later).

Safety: the command comes from the repository, so running it automatically when the worktree is created would run code from any repository the user opens. The user must approve it before it first runs, and again whenever it changes.

Open questions for design:
- Config file name and location (for example .pi/worktree.json), and its schema. Leave room for the later fields: files to copy and a teardown command.
- Whether this is a fork patch inside GitWorktreeManager / app-store-worktree.ts (every caller of createWorktree, including the three call sites in app-store-worktree.ts) or something the lifecycle plugin does.
- Which shell runs the command on macOS, Linux and Windows.
- Where approvals are stored, and what identifies an approved command (exact text or a hash).
- Whether worktree creation waits for setup or setup runs in the background. This interacts with the status task that depends on this one.

Related: TASK-29 (worktree cleanup on task close), TASK-31 (new-machine setup, which fills the pnpm store).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Creating a worktree in a git repository whose checked-in config declares a setup command runs that command exactly once with the new worktree as its working directory (unit test in a temp repo: the command writes a marker file and the marker exists in the new worktree)
- [ ] #2 The setup command receives the primary checkout's absolute path in a documented environment variable (test: the command writes the variable to a file and its content equals the repository root)
- [ ] #3 In a repository with no setup config, worktree creation spawns no extra process and shows no prompt, exactly as before (test)
- [ ] #4 The first time a project's setup command would run, the user sees the exact command and must approve it; declining still creates the worktree but does not run the command (test)
- [ ] #5 After the declared command text changes, approval is asked again; an unchanged, already approved command runs without asking (test)
- [ ] #6 A setup command that exits non-zero neither removes the worktree nor blocks using it; its exit code and full stdout and stderr are saved to a per-worktree log file whose path is recorded with the worktree (test)
- [ ] #7 The config file format, the environment variable and the approval behaviour are documented in a file under docs/
- [ ] #8 On the real Electron app, creating a Worktree thread in a fixture repository with a setup command produces the command's marker file in the new worktree (Playwright e2e test)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-06: archived at the user's choice after measuring the problem. Across 58 agent threads in that day's 18 pi-gui worktrees, agents installed on their own (about 11s per install), 8 threads lost a turn or so to a missing-module error first, and none skipped checks. That does not justify a config format, approval prompt and status UI. Replaced by TASK-95, a one-line instruction in AGENTS.md. Restore this task if setup becomes slow (minutes), needs secrets, or is needed across many repositories.
<!-- SECTION:NOTES:END -->
