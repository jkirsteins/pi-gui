---
id: TASK-20
title: Setup and rebuild documentation in the Obsidian vault
status: Done
assignee: []
created_date: '2026-12-05T18:02:00Z'
updated_date: '2026-12-05T19:20:09Z'
labels:
  - docs
milestone: m-0
dependencies:
  - TASK-1
  - TASK-2
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: docs
ordinal: 20000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: goal 7 of the design is documentation and a repeatable rebuild for a new computer. Several steps of this setup are not obvious and were found the hard way; without a note they will be found the hard way again.

Decided:
- Reference documentation lives in the Obsidian vault folder `Pi Setup/`, as `Setup and rebuild.md`, next to the design, the build plan and the build ledger. (Writer's call: reference docs in the vault, config and install script with the code.)
- It covers: what is installed and where each config file lives; how to launch the fork; how to update the fork from upstream (fetch, fast-forward `main`, merge into `jk`) and how to bump pi; how to start a task (New thread, Worktree); how to add a repo or an MCP server; the manual sign-in steps; and known limits.
- Manual steps that cannot be automated are a checklist: pi `/login`, the three MCP sign-ins (`/mcp login`), `pup auth login`.
- The plan's close-out also updates the design document's "Current state" section, which still describes the state before the build (no fork, pnpm and openspec not installed).

Findings that must be in the document (build ledger):
- Node 26 has no corepack, so pnpm is installed with npm.
- Electron's own installer silently unpacks nothing under Node 26. The cached Electron zip is unpacked by hand with `ditto` and `path.txt` is written by hand. Without this the app does not launch.
- The update checker only notifies about upstream releases and opens the releases page; it never installs.
- The lifecycle plugin lives in the fork at `plugins/lifecycle/` and is loaded through `packages` in `~/.pi/agent/settings.json`.
- pi older than 1.8.0 is refused by the user's Claude subscription sign-in ("out of extra usage"), so the fork must stay on a pi version that works with it.
- Known limits: a parent is not woken when a child finishes; the edit guard covers only the edit and write tools; the review round cap is prompt-only; workers have the user's full access; runs in progress at quit are not resumed automatically.

Deferred: the install script that links or copies config into `~/.pi/agent`, and the step in the user's `bootstrap` skill that runs it (a Later task).

Design's done-when: following the document on a clean user account reproduces the setup without undocumented steps.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The file ~/Documents/Obsidian/Pi Setup/Setup and rebuild.md exists
- [ ] #2 grep finds in it: the npm install of pnpm, the ditto unpack of the Electron zip with path.txt, the upstream update steps, the pi bump steps, how to start a task, and the three manual sign-ins
- [ ] #3 Every command in the document's launch section, run as written on this Mac, ends with the fork's main window open
- [ ] #4 LC_ALL=C grep -n '[^[:print:][:space:]]' on the file prints nothing
- [ ] #5 The design document's Current state section describes the state after the build
- [ ] #6 Following the document on a clean macOS user account reproduces the setup with no step that is not in it
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. Obsidian vault, folder 'Pi Setup': 'Setup and rebuild.md' (run, work, update, rebuild, sign-ins, known limits) next to the design.
<!-- SECTION:FINAL_SUMMARY:END -->
