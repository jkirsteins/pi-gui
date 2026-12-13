---
id: TASK-115
title: Offer lifecycle setup when a thread starts in a git project without OpenSpec
status: Done
assignee: []
created_date: '2026-12-06T17:47:31Z'
updated_date: '2026-12-06T21:50:44Z'
labels:
  - lifecycle
  - plugin
dependencies: []
references:
  - plugins/lifecycle/extensions/lifecycle.ts
  - plugins/lifecycle/src/backlog.ts
  - plugins/lifecycle/src/state.ts
priority: medium
type: feature
ordinal: 115000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the lifecycle switches on only when the thread runs in a task worktree AND the checkout has openspec/config.yaml (active in plugins/lifecycle/extensions/lifecycle.ts:116). pi-gui still creates a worktree for every new thread, so in a git project without OpenSpec a thread looks like a task thread but runs as a plain pi thread: no stages, no task state, no edit guard, no always-push rule. The user cannot tell from the sidebar (there is simply no stage badge) and assumes the lifecycle rules apply.

Seen on 2026-12-06 in the Wordlike project (no openspec/ folder): the thread "Import AppStore management skill" (worktree .../worktrees/wordlike/there-is-a-claude-1be962) edited .gitignore, added .agents/skills and .claude/skills/appstore, and ended its turn with "Nothing is committed yet". The user had to ask why the changes were not committed and took it for a lifecycle bug. The worktree had no .pi/task/state.json.

Decided by the user (2026-12-06): fix this by offering the lifecycle setup in such projects, not by widening TASK-88 (turn-end commit and push) to non-lifecycle threads.

Precedent: the backlog_init tool already offers to create a Backlog.md backlog in a project that has none, only after the user confirms (plugins/lifecycle/src/backlog.ts). The OpenSpec setup should follow the same pattern: ask, then set up and commit only the new files. Related: TASK-88 (turn-end push for lifecycle threads), TASK-30 (where OpenSpec files live for repositories the user does not own; a project the user does not own may need a different answer than "add openspec/ to the repo").

Decided by the user (2026-12-06, later): be opinionated. Setup is the recommended answer, not a neutral offer. Setting up OpenSpec also sets up the project's agent instructions: AGENTS.md gets a short lifecycle section (behaviour changes go through an OpenSpec change; the living specs are in openspec/specs/), and every CLAUDE.md is a symlink to the AGENTS.md next to it. The section matters beyond lifecycle threads: agents in the primary checkout, or tools like Claude Code that never see the lifecycle prompts, otherwise have no reason to look for OpenSpec.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When a thread starts in a pi-gui task worktree of a git project with no openspec/config.yaml, the thread is told the lifecycle is off and why, and the user is offered the setup in a question card
- [ ] #2 The question card recommends the setup: it is the first option and the card says what the thread runs without (stages, edit guard, always-push)
- [ ] #3 The offer is made at most once per project unless the user asks again; declining is remembered and threads in that project then run without further prompts
- [ ] #4 On confirmation the plugin runs the OpenSpec setup in the primary checkout, commits only the files the setup created or changed (OpenSpec, AGENTS.md, CLAUDE.md), and the next thread in that project starts with the lifecycle active
- [ ] #5 The setup creates a root AGENTS.md with the lifecycle section when none exists, or adds the section to the existing AGENTS.md without touching its other content; running the setup again changes nothing
- [ ] #6 After setup, every AGENTS.md in the repository has a CLAUDE.md symlink to it next to it: a missing CLAUDE.md is created as the symlink, and a regular CLAUDE.md has any content not already in AGENTS.md merged into AGENTS.md before it is replaced, so nothing from it is lost
- [ ] #7 The setup never commits or changes unrelated files in the primary checkout and never rebases or force-pushes
- [ ] #8 A thread running without the lifecycle in a task worktree is visibly marked as such in the sidebar or thread header, so it cannot be mistaken for a lifecycle thread
- [ ] #9 Projects that are not git repositories, and the primary checkout itself, are not offered the setup
- [ ] #10 Tests in plugins/lifecycle/test cover the offer, the decline memory, and the setup against a real temporary git repository, including AGENTS.md creation, idempotent section update, and the CLAUDE.md cases (missing, already a symlink, regular file with extra content); an Electron test asserts the no-lifecycle marker
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change lifecycle-setup-offer, archived as openspec/changes/archive/2026-12-06-lifecycle-setup-offer. Merged in PR #29 (merge commit 8b9fb0bb). Review notes became TASK-149 to TASK-154.
<!-- SECTION:NOTES:END -->
