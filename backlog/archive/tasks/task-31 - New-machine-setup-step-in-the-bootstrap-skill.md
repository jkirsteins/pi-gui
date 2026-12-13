---
id: TASK-31
title: New-machine setup step in the bootstrap skill
status: To Do
assignee: []
created_date: '2026-12-05T18:04:57Z'
updated_date: '2026-12-13T17:24:17Z'
labels:
  - docs
  - plugin
milestone: m-1
dependencies:
  - TASK-20
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
priority: medium
type: chore
ordinal: 31000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: goal 7 of the design is a repeatable rebuild on a new computer. The user already has a `bootstrap` skill (in the `claude-toolkit` repo) that sets up a new machine: tools, shell, Claude Code settings, plugins, MCP servers, repos. The design adds a pi step there "because that skill is already where new-machine setup lives".

Decided (design section 7):
- An install script links or copies the config into `~/.pi/agent` (and later the Chief's folder): settings, `mcp.json` without secrets, the role table, the Chief persona, the registry script.
- Community packages are listed, with pinned versions, in pi's settings.
- The `bootstrap` skill gets a pi step that runs the install script.
- Manual steps that cannot be automated are a documented checklist: pi `/login`, the three MCP sign-ins, `pup auth login`.
- Done when: following the document on a clean user account reproduces the setup without undocumented steps.

What changed since the design: the design placed the user's own pi package in a `pi/` folder of `claude-toolkit`, installed with `pi install`. During the build the lifecycle plugin moved into this fork at `plugins/lifecycle/` (ledger ruling), loaded through `packages` in `~/.pi/agent/settings.json`. So the step must also get the fork cloned and built, and point pi's settings at the plugin's path inside it.

Steps the script or the checklist must cover (found during the build): pnpm installed with npm because Node 26 has no corepack; the Electron zip unpacked by hand with `ditto` plus `path.txt` because Electron's installer unpacks nothing under Node 26; the global installs of `@fission-ai/openspec` and `backlog.md`; `pup skills install --dir ~/.pi/agent/skills --type skill`.

Open questions:
- Where the install script lives now that the plugin is in the fork: in the fork, or in `claude-toolkit` next to `bootstrap`.
- Whether `~/.pi/agent/AGENTS.md` (a symlink to `~/.claude/CLAUDE.md`) is created by this step or already by `bootstrap`.
- Whether the step builds the fork from source or installs a packaged app (see the packaging task).

This is the second half of deferred item 7.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Running the install script on a user account with no ~/.pi/agent config creates settings.json with the lifecycle plugin's path under packages and mcp.json with the three servers and no secret
- [ ] #2 Running the install script a second time changes no file (git status and checksums unchanged)
- [ ] #3 After the script, ls ~/.pi/agent/skills | grep -c '^dd-' prints 7, and openspec --version and backlog --version exit 0
- [ ] #4 The bootstrap skill's instructions contain a pi step that runs the script and then prints the manual checklist: pi /login, three MCP sign-ins, pup auth login
- [ ] #5 On a clean macOS user account, bootstrap plus the checklist ends with the fork launching and a new Worktree thread showing a title that starts '[Discuss]'
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:24:17Z

---

Closed in the 2026-12-13 backlog trim: speculative or nice-to-have with no current demand. Restore it when it becomes a priority. New-machine setup lives in the separate claude-toolkit bootstrap skill, not this repo; the in-app side is TASK-180.

---
<!-- COMMENTS:END -->
