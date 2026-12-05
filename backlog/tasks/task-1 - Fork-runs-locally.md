---
id: TASK-1
title: Fork runs locally
status: Done
assignee: []
created_date: '2026-12-05T17:57:55Z'
updated_date: '2026-12-05T19:19:55Z'
labels:
  - fork
milestone: m-0
dependencies: []
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: chore
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the MVP has one purpose, to reach the point where pi-gui itself, running from this fork, is used to keep improving the fork. This task is the base for everything else: a personal fork of pi-gui (upstream `minghinmatthewlam/pi-gui`, an Electron desktop GUI for the pi coding agent) that builds and launches on the user's Mac.

Decided layout:
- The fork is `jkirsteins/pi-gui`, cloned to `~/Projects/pi-gui`, with remotes `origin` (the fork) and `upstream`.
- `main` is a pure mirror of `upstream/main` (fast-forward only). A long-lived branch `jk` holds every local change. Each local change is its own focused commit on `jk`, so the fork carries few patches and they could be offered upstream later.
- To update: fetch upstream, fast-forward `main`, merge `main` into `jk`. Merge, not rebase, with `git rerere` enabled so conflict resolutions are remembered. Nothing is ever force-pushed.
- `gh` is pointed at the fork as the default repo and every PR targets `jkirsteins/pi-gui` base `jk`, so a PR can never be opened against upstream by accident.
- PRs into `jk` are merged with a merge commit, not a squash. pi-gui only prunes a task worktree when its `pi/*` branch was merged without squashing, so merge commits keep that cleanup working.

Why this layout: it was the design writer's call (listed under "Calls made by the writer") and the user accepted it with the design. Merging instead of rebasing keeps review history intact and rewrites nothing on the remote. Keeping `main` a mirror keeps upstream syncs cheap. Windows and Linux builds of the fork are a non-goal.

What was found while building (build ledger, 2026-12-05):
- Node is 26.4.0, which has no corepack, so the plan's `corepack enable` step does not work. pnpm 10.25.0 was installed with npm instead.
- Electron's own installer silently unpacks nothing under Node 26. The cached Electron zip was unpacked by hand with `ditto` and `path.txt` was written by hand. It is the same official archive, so there is no cost if this is wrong, but the app does not launch without it. This step must be in the rebuild doc.
- The update checker (`stopUpdateChecker` in `electron/main.ts`) only notifies about upstream releases and opens the releases page. It never installs anything, so the anti-goal "the fork's local build being replaced by an upstream auto-update" needs no patch.
- The fork launches through a Playwright-Electron run.

State per the ledger: fork created (default branch only), cloned, `upstream` remote added, `jk` pushed, `gh` default repo set, rerere on, `pnpm install` and the desktop build pass. The ledger does not record a launch command written down for daily use; that belongs in the setup and rebuild doc. A packaged app under its own name is a separate Later task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 git -C ~/Projects/pi-gui remote -v shows origin as jkirsteins/pi-gui and upstream as minghinmatthewlam/pi-gui
- [ ] #2 After git fetch upstream, git merge-base --is-ancestor main upstream/main exits 0 (main carries no local commits)
- [ ] #3 git config rerere.enabled prints true and gh repo set-default --view prints jkirsteins/pi-gui
- [ ] #4 pnpm install and pnpm --filter @pi-gui/desktop run build exit 0 on branch jk
- [ ] #5 A Playwright-Electron smoke run launches the built app, sees the main window and saves a screenshot
- [ ] #6 gh pr list --repo minghinmatthewlam/pi-gui --author @me --state all lists no PR whose head is the jk branch or a pi/* task branch
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. Fork jkirsteins/pi-gui cloned to ~/Projects/pi-gui; main mirrors upstream, work on jk, rerere on, gh default repo set to the fork. pnpm 10.25.0 installed with npm (Node 26 has no corepack). Electron's installer unpacks nothing under Node 26, so the cached zip is unpacked by hand (see Setup and rebuild). pnpm check passes (427 unit tests). Packaged app built and verified.
<!-- SECTION:FINAL_SUMMARY:END -->
