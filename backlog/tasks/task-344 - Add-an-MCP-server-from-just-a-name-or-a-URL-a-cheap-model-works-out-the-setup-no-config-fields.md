---
id: TASK-344
title: >-
  Add an MCP server from just a name or a URL: a cheap model works out the
  setup, no config fields
status: To Do
assignee: []
created_date: '2026-12-12T11:14:34Z'
updated_date: '2026-12-12T11:42:41Z'
labels:
  - mcp
  - desktop
  - ux
dependencies: []
references:
  - >-
    backlog/tasks/task-69 -
    Inline-needs-your-OK-card-for-MCP-sign-in-and-backlog-setup.md
  - >-
    backlog/tasks/task-58 -
    Auto-title-fails-for-threads-on-extension-registered-providers-e.g.-claude-bridge.md
  - >-
    backlog/tasks/task-80 -
    MCP-error-text-in-Settings-never-shows-secrets-from-a-stdio-servers-output.md
  - >-
    backlog/tasks/task-244.4 -
    Intent-tab-in-the-right-side-panel-every-thread-shows-what-it-is-trying-to-achieve.md
  - >-
    backlog/tasks/task-350 -
    Rethink-MCP-add-and-sign-in-UX-from-first-principles-finish-setup-where-it-started-never-in-an-unrelated-thread.md
priority: high
type: feature
ordinal: 385000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: adding an MCP server today means filling a form in Settings > MCP servers > Add server: Name, What it does, Type (Command or URL), and a URL or command. Env vars and headers can only be added by editing ~/.pi/agent/mcp.json by hand. The user has to know whether the service even has an MCP server, where it lives, whether it is remote or a local command, and what keys it needs. The user wants to say "add namecheap" or paste a URL (a docs page, a GitHub repo or an MCP endpoint) and have pi-gui figure out the details itself. The user said plainly: they do not want to deal with config options.

Decided by the user:
- Input is a service name or any URL. pi-gui finds the server and its setup itself.
- The research is done by a cheap model the user can choose, not by the thread's main model.
- The UI is open. Candidates: the Add server form shrinks to one field, and/or any thread accepts "add the X MCP server". The design picks.

Context:
- Some services need a secret (API key, account name) or extra setup on their side (for example an IP allow-list). These cannot be guessed. They should be asked for in plain words only when needed, never as a raw env or header editor.
- Thread titles already use a cheap model: a hardcoded fallback list in TASK-58 (claude-haiku, gpt-mini, gemini-flash). The user cannot choose it. A user-chosen cheap model could later serve titles too; that is not in scope here.
- Remote servers that need OAuth already sign in through /mcp login and the Settings Sign in button. TASK-69 plans an inline sign-in card in the thread, which this flow could reuse.

Related: TASK-69 (inline sign-in card), TASK-17 (bundled Vercel, Cloudflare, OpenRouter servers), TASK-80 (MCP error text never shows secrets), TASK-180 (first-run setup wizard), TASK-58 (title model fallback).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The user can add a server by giving only a service name or a URL, without choosing a type or typing a command, URL, env var or header
- [ ] #2 Before anything is saved, the user sees in plain words what will be added (server, what it does, where it runs) and confirms or cancels
- [ ] #3 When the server needs a secret or account detail, the user is asked for just that value in plain words, and the value is never shown in logs, errors or the transcript
- [ ] #4 When no MCP server can be found for the name or URL, the user is told so and nothing is saved
- [ ] #5 The research runs on a cheap model the user picks in Settings, and the thread's main model is not used for it
- [ ] #6 After confirming, the server is saved, starts in open threads, and shows as connected with its tool count in Settings; servers that need OAuth go through the existing sign-in
- [ ] #7 Tests cover adding by name, adding by URL, a server that needs a secret, and a name with no server found, with the model's answers stubbed
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: TASK-244.4 (Intent tab) also needs a user-chosen cheap model, to write the intent of plain threads. Make the model setting general (one cheap-model setting), not MCP-only.

2026-12-12: TASK-350 (High) rethinks where sign-in happens. The add-by-name-or-URL flow here should end in the sign-in step TASK-350 decides (likely in the same place the user added the server).
<!-- SECTION:NOTES:END -->
