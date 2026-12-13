---
id: TASK-4
title: 'Lifecycle plugin: role briefs and the model and effort table'
status: Done
assignee: []
created_date: '2026-12-05T17:58:48Z'
updated_date: '2026-12-05T19:19:58Z'
labels:
  - plugin
  - lifecycle
milestone: m-0
dependencies:
  - TASK-3
references:
  - >-
    /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi agent setup -
    design.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Build ledger.md
  - /Users/janis.kirsteins/Documents/Obsidian/Pi Setup/Pi MVP build plan.md
priority: high
type: feature
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the model policy is "implementation on Sonnet, everything else on Opus", and the design's rule is that anything that must always hold is enforced by code, not by a prompt. This task is the part of the lifecycle plugin that turns a worker's brief into the right model, effort and thread name.

Where the plugin lives: the design placed it in a pi package under `claude-toolkit/pi/`. Ruling during the build (ledger): it lives in this fork at `plugins/lifecycle/` on `jk`, because the user asked mid-build to treat the setup as one product with its behaviour in the fork's OpenSpec specs, and a spec's checks must run in the repo the spec lives in. Cost if wrong: move one folder and one settings path. It is loaded through `packages` in `~/.pi/agent/settings.json`, so both the pi CLI and pi-gui use it. The build plan names the package `pi-lifecycle` and gives it pure TypeScript modules (roles, state, spec, gates, guard, gate agent) with unit tests, one extension file that only wires them to pi events and tools, and Markdown prompt files. The TypeScript runs under Node 26 type stripping (`node --test`): relative imports end in `.ts`, no enums, no parameter properties, no namespaces.

The role table (one config file, `roles.json`):
- lead: `anthropic/claude-opus-5-5`
- implementer: `anthropic/claude-sonnet-5-5`
- verifier: `anthropic/claude-opus-5-5`
- reviewer: `anthropic/claude-opus-5-5`
- babysitter (PR Babysitter): `anthropic/claude-opus-5-5`
- the one-call gate check also runs on Opus 5.5
- the Chief (Opus 5.5, high effort, fixed) is in the design's table but is deferred with the Chief task.

The rule: agents choose effort, never model. Only the user can change a model. In the MVP the user does that on pi-gui's New thread screen or with pi-gui's own model and effort selector on the thread at any time. If the user changes a thread's model by hand after the role was applied, the extension must not change it back.

How a role is applied: the lead starts every worker from a brief. The first line of the brief is a header, exactly `Role: <role> | Effort: <effort> | Task: <task name>`, with effort one of minimal, low, medium, high, xhigh, max. On a thread's first run the extension parses the header in the `input` / `before_agent_start` hook and calls `setModel`, `setThinkingLevel` and `setSessionName` before the first model call. A missing effort uses the table default. A malformed header or an unknown role leaves the thread on its current model and tells the thread the header was not understood, instead of silently running on the wrong model. Text with no header is not a brief; in a task worktree such a thread becomes the lead.

Found in the spike: the calls take effect before the first model call on pi 1.8.0 inside pi-gui, and a child made with pi-gui's `create_child_thread` gets its role model through the plugin. The header must be matched on the first line only: the spike's regex used the multiline flag and also renamed the parent thread.

Starting a task lead is manual in the MVP: the New thread screen already offers the project, Local or Worktree, model, effort and per-thread extension flags. The user picks Worktree.

Ruled out:
- `@gotgenes/pi-subagents` (a community subagent package): per-agent model and effort are built in, but its agents are not threads. In pi-gui they would show only as text lines and the user could not talk to one.
- `pi-maestro`: the closest ready-made spec, build, verify flow, but it has its own spec format instead of OpenSpec, fixed per-role models, no PR stages, and shows status text only.
- Chosen instead: pi-gui child threads, because the user wants to open and talk to each agent and see agents and stages in pi-gui.

Deferred from the fuller design: a `start_thread` tool that enforces the table at creation, an agent asking the user to confirm a model override in a popup, and per-task overrides recorded in the Chief's ledger. See the Later tasks for the start-thread fork patch and the Chief.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 node --test in plugins/lifecycle passes the role tests: a valid header parses, a missing effort uses the table default, an unknown role returns an error, text without a header returns undefined
- [ ] #2 A test asserts roles.json maps implementer to anthropic/claude-sonnet-5-5 and lead, verifier, reviewer and babysitter to anthropic/claude-opus-5-5
- [ ] #3 A test asserts a header on any line other than the first is ignored (regression for the multiline regex found in the spike)
- [ ] #4 In pi-gui, a child thread whose brief starts with 'Role: implementer | Effort: medium | Task: x' shows Sonnet 5.5 and medium effort on its model chip, and one starting 'Role: verifier | Effort: high | Task: x' shows Opus 5.5 and high
- [ ] #5 A brief naming an unknown role leaves the thread's model unchanged and posts a visible message that the header was not understood
- [ ] #6 After the user changes a thread's model by hand, the next run in that thread still uses the user's model
- [ ] #7 Headless: the pi 1.8 CLI in a scratch repo applies the role from a brief header
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Done 2026-12-05. plugins/lifecycle/src/roles.ts and roles.json. First line of a brief: 'Role: <role> | Effort: <effort> | Task: <name>' (backticks, bold or a quote mark around it are tolerated). Implementer runs on Sonnet 5.5, every other role on Opus 5.5, all through the claude-bridge provider. Agents choose effort, never model. The lead's model is the user's choice on the New thread screen. Specs: openspec/specs/role-models.
<!-- SECTION:FINAL_SUMMARY:END -->
