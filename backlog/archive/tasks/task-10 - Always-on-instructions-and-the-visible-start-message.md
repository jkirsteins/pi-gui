---
id: TASK-10
title: Always-on instructions and the visible start message
status: Done
assignee: []
created_date: '2026-12-05T18:00:28Z'
updated_date: '2026-12-05T19:20:02Z'
labels:
  - plugin
  - lifecycle
  - ux
milestone: m-0
dependencies:
  - TASK-5
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: feature
ordinal: 10000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the lifecycle is driven by three layers, weakest to strongest: always-on instructions, role briefs, and enforcement in code. This task is the first layer plus the one thing that makes it visible. Every thread must know that work follows the lifecycle even when nobody tells it, and the user must be able to see what a thread was told.

What is always on (a few lines added to the system prompt of every thread, kept in `prompts/always.md` in the plugin):
- The lifecycle: all work follows it, the contract is an OpenSpec change, and where the details are.
- Verify, do not defer:
  - An agent that can check something itself checks it now. It does not stop to ask "do you want me to verify?" and does not write "this will need verifying later".
  - Before design, every assumption the design rests on is tested first, in a throwaway spike if needed, and the design records the result, not the open question.
  - After implementation, the agent runs the checks itself and reports what it ran and what happened.
  - The only reasons to stop are things only the user can supply: a decision, a credential or sign-in, or approval to spend money or take an irreversible action.
- Always push: work never sits only on the local machine (details in the Build to PR gate task).
- Backlog: when to capture an idea and which tools to use (details in the Backlog.md MCP task). Workers get one line instead: report ideas to the lead.
- The user's writing rules apply to everything agents write: no em dashes, only typable characters.

How it is delivered: pi offers three ways to add standing instructions: instruction files (`AGENTS.md` in `~/.pi/agent`, the working folder or its parents), `APPEND_SYSTEM.md` (global or per project), and a plugin hook that edits the system prompt before each run. The plugin hook was chosen because it ships with the user's package, can differ per role, and leaves `~/.pi/agent/AGENTS.md` (a symlink to the user's Claude Code rules, `~/.claude/CLAUDE.md`) untouched. The design applies it in any repo that has an `openspec/` folder; the build plan adds that in a repo without `openspec/` or `backlog/` the extension must not throw and only adds the always-on note. The prompts are appended on every run, so they do not depend on the model remembering.

Visibility: pi-gui has no screen that shows a thread's system prompt or loaded instruction files. So the plugin posts one visible message at the start of each thread naming its role, model, effort, stage and the instruction files in force, and the instructions themselves are plain Markdown files in the package that the user can open. A worker's brief is always visible because it is the first message of its thread. A real panel in the GUI is a Later task.

Found in the spike: on pi 1.8.0 inside pi-gui, system prompt injection works and a visible custom message renders.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 plugins/lifecycle/prompts/always.md exists and a test asserts it covers the lifecycle, verify do not defer, always push and backlog capture
- [ ] #2 LC_ALL=C grep -n '[^[:print:][:space:]]' plugins/lifecycle/prompts/*.md prints nothing (the prompt files are plain ASCII)
- [ ] #3 A test asserts the system prompt built for a run contains the text of always.md on the first run and on a later run
- [ ] #4 In pi-gui, the first run of a new thread shows one visible message naming role, model, effort, stage and the prompt files in force; a second run in the same thread does not post it again
- [ ] #5 Starting a thread in a repo with no openspec/ folder raises no extension error
- [ ] #6 readlink ~/.pi/agent/AGENTS.md still points to the user's ~/.claude/CLAUDE.md after the plugin is installed
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. A before_agent_start hook appends prompts/always.md, the role prompt and prompts/backlog.md plus the task state to the system prompt on every run, and posts one visible message naming role, model, effort, stage and the files in force. Verify-do-not-defer, always-push and no-rebase rules are in always.md.
<!-- SECTION:FINAL_SUMMARY:END -->
