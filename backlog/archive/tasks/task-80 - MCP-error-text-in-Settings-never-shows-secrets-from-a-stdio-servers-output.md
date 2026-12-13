---
id: TASK-80
title: MCP error text in Settings never shows secrets from a stdio server's output
status: To Do
assignee: []
created_date: '2026-12-06T12:58:28Z'
updated_date: '2026-12-13T17:16:52Z'
labels:
  - mcp
  - security
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/6
priority: low
type: bug
ordinal: 79000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while verifying change mcp-sign-in-ui (PR #6). Settings > MCP servers shows pi's own error text for a failed server, taken from `pi mcp list --json`. For a stdio server pi includes the server's stderr, so a server that prints its environment puts values such as API keys from `env` on screen (verified: `"error": "write EPIPE\nSECRETENV"`). The rest of the MCP settings deliberately never shows `env`, `headers` or `oauth` values. URL credentials in the same error text are redacted in PR #6; stdio output is not.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A failed stdio server whose stderr contains a value from its configured env does not show that value in Settings or send it to the renderer
- [ ] #2 The error shown still says why the server failed
- [ ] #3 A test covers a stdio server that prints an env value and then fails
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:16:52Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-350, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
