---
id: TASK-470.20
title: >-
  Decide which Claude plan sign-in pi-gui keeps, before the Claude bridge is
  removed
status: To Do
assignee: []
created_date: '2026-12-31T10:54:00Z'
labels:
  - providers
  - billing
  - decision
dependencies: []
references:
  - https://code.claude.com/docs/en/legal-and-compliance
  - https://code.claude.com/docs/en/agent-sdk/overview
  - >-
    https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan
parent_task_id: TASK-470
priority: high
type: spike
ordinal: 802000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Problem: TASK-470 removes the bundled Claude bridge and moves every Claude plan thread to pi's built-in "Claude Pro/Max" sign-in. By Anthropic's published text, that is the path with the higher terms risk. TASK-470 does not mention the terms. Only the user can decide which risk to take.

Found by the Rust feasibility study (TASK-442.1) on 2026-12-31. This is not legal advice.

The two paths today:
- Claude bridge: drives the user's own installed `claude` binary through the Agent SDK. The user signs in with Claude Code. pi-gui never handles the token.
- pi built-in sign-in: uses Claude Code's OAuth client ID, stores the tokens itself, and presents each request as Claude Code. Source: node_modules/@earendil-works/pi-ai/dist/api/anthropic-messages.js, lines 49-50 ("Stealth mode"), 934 (user agent claude-cli) and 1060 (system prompt), pi-ai 1.12.0.

What the pages say (read 2026-12-31, no page dates shown):
- Legal page: "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users." Developers "may not collect, store, or intermediate Claude.ai credentials or session tokens".
- Same page, on what stays allowed: an end user "signing in to the unmodified Claude Code binary with their own Claude subscription".
- Agent SDK page, a doubt about the bridge too: "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK."

Why TASK-470 wanted the bridge gone still counts: users see plumbing names, and the bridge has its own failures (for example "Session boundary <uuid> is absent from the transcript").

Possible answers, a proposal only: keep the bridge under the hood and hide its name; go on with TASK-470 and accept the risk; ask Anthropic for written approval first; offer only API keys for Claude.

TASK-470.9, TASK-470.10 and TASK-470.11 wait on this decision.

Related tasks: TASK-442.1, TASK-48, TASK-470.14, TASK-563.3, TASK-563.9
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The user has chosen which Claude plan sign-in pi-gui keeps, with the terms and the risk of each path in front of them
- [ ] #2 TASK-470 and its open subtasks match that choice
<!-- AC:END -->
