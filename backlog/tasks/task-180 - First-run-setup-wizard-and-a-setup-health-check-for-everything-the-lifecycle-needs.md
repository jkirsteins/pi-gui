---
id: TASK-180
title: >-
  First-run setup wizard and a setup health check for everything the lifecycle
  needs
status: To Do
assignee: []
created_date: '2026-12-06T22:49:54Z'
updated_date: '2026-12-31T10:26:21Z'
labels:
  - onboarding
  - settings
  - lifecycle
  - mcp
dependencies:
  - TASK-470.7
references:
  - plugins/lifecycle/roles.json
  - plugins/lifecycle/src/gates.ts
  - plugins/lifecycle/src/setup.ts
  - apps/desktop/src/features/settings/model-onboarding.ts
  - apps/desktop/electron/mcp/mcp-status-owner.ts
  - openspec/changes/archive/2026-12-06-mcp-sign-in-ui/design.md
  - >-
    backlog/tasks/task-563 -
    Epic-a-headless-server-runs-your-threads-and-workers-and-you-control-it-from-the-phone.md
priority: medium
type: feature
ordinal: 178000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why this exists: the task lifecycle only works when a set of accounts and command-line tools are in place, and today nothing tells the user what is missing. A fresh install opens with no provider signed in, and the first sign of trouble is a failing thread or gate (for example `gh pr view` or `openspec validate` failing inside set_stage). The only existing hint is the "No models available" notice (apps/desktop/src/features/settings/model-onboarding.ts), which covers models, not the lifecycle. The user wants a first-run wizard that walks through signing in to Anthropic and OpenAI and setting up the rest in one pass, plus a lasting health check that says "please set X up" whenever something required is missing.

What the lifecycle depends on (checked 2026-12-06 on the user's machine):
- Models: every role in plugins/lifecycle/roles.json uses the `claude-bridge` provider (package `npm:pi-claude-bridge` in ~/.pi/agent/settings.json), which authenticates through the Claude Code CLI (`claude`), not through pi's `/login`. pi's own auth.json holds `anthropic`, `openai` and `openai-codex`. The user states OpenAI is also needed for the lifecycle, though no role uses it today. So the required providers should be read from roles.json (plus the default model), not hard-coded, and a provider that is only used by a role counts as required.
- Command-line tools the lifecycle runs: `git` (with user.name and user.email set, since it commits), `gh` (installed and `gh auth status` signed in; plugins/lifecycle/src/gates.ts), `openspec` (gates.ts, setup.ts), `backlog` (backlog_init and the backlog MCP server), and `claude` when claude-bridge is in use.
- MCP servers in ~/.pi/agent/mcp.json that need OAuth sign-in (today vercel, cloudflare, openrouter; tokens in mcp-auth.json). The sign-in flow and status already exist from the change mcp-sign-in-ui (Settings > MCP and the sidebar badge); the wizard should reuse them, not add a second flow.

Other things worth setting up in the same pass (suggestions, settle in discuss):
- Default model and effort, using the existing model onboarding.
- macOS notification permission, so a lead waiting on approval or a finished worker can reach the user (apps/desktop/electron/platform/notification-manager.ts).
- Optional: add a first project and run the lifecycle setup / backlog_init in it.
- Optional, user-specific tools found on PATH (for example `pup auth login` for Datadog) can be listed as optional, never as blockers.

Related: TASK-31 keeps the install script and new-machine steps; this task replaces its manual sign-in checklist with an in-app flow. TASK-69 adds the inline sign-in card in threads; the health check and that card should share one source of "what needs sign-in". TASK-34 (packaged app) is where a first-run wizard matters most.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 On first launch with no provider signed in, the app shows a setup wizard before the first thread, and it can be skipped
- [ ] #2 The wizard lists each required item (Anthropic, OpenAI, gh sign-in, git identity, openspec, backlog, claude CLI when claude-bridge is used) with its status and a fix action: a sign-in button for accounts, an install or run command for CLI tools
- [ ] #3 The list of required providers is derived from the lifecycle's role table (plugins/lifecycle/roles.json, through one function that later role overrides can extend) and the default model; adding a role that uses a new provider makes that provider required without code changes
- [ ] #4 MCP servers from mcp.json that need sign-in appear in the wizard as optional items, signed in through the same flow as Settings > MCP
- [ ] #5 A Settings > Setup page shows the same checks at any time, with a Re-check button
- [ ] #6 While a required item is missing, a dismissible notice names it and its fix (for example 'Sign in to OpenAI: the reviewer role needs it'), and it disappears once the item is fixed
- [ ] #7 Each check has a unit test with the check's inputs faked (missing, present, signed out), and an Electron test shows the wizard on a fresh profile and not on a configured one
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-06T22:51:45Z

---

2026-12-06: per-role model and effort overrides split out to TASK-181 (depends on this task). Keep the wizard open to an extra step and read required providers through one function, so TASK-181 can plug in without rework.

---

created: 2026-12-24T07:13:39Z

---

2026-12-24: provider sign-in, default billing type, model and effort now come from TASK-470.7 (onboarding in epic TASK-470). This wizard should reuse that step for Anthropic and OpenAI and drop the claude CLI check (the bridge is retired in TASK-470.11).

---

created: 2026-12-31T10:26:21Z

---

2026-12-31: epic TASK-563 (a headless server runs your threads and workers, and you control it from the phone) offers the app's first-run setup in a server's terminal (TASK-563.3) and on the paired phone (TASK-563.9). The user's words: "Also consider that setup can happen via cli or a paired phone. I assume setup is provider login etc. So we could pair phone and finish connecting there." Once this wizard and health check exist, a server's setup offers their items too.

---
<!-- COMMENTS:END -->
