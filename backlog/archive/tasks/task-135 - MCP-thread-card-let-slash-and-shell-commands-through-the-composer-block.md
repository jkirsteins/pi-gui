---
id: TASK-135
title: 'MCP thread card: let slash and shell commands through the composer block'
status: To Do
assignee: []
created_date: '2026-12-06T19:07:09Z'
updated_date: '2026-12-13T17:16:45Z'
labels:
  - mcp
  - desktop
dependencies: []
priority: medium
type: enhancement
ordinal: 135000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #14 (mcp-inline-sign-in-card). The composer block (apps/desktop/electron/conversation/app-store-composer.ts:484, apps/desktop/src/features/conversation/hooks/use-session-composer.tsx:116/407) also refuses slash commands and `!` shell commands. While an MCP card is open, the person cannot run `/mcp`, `/compact`, `/login` or a shell command in that thread. This is probably stricter than intended. Consider blocking only prompts to the model and letting runtime, extension and shell commands through. Needs a spec change to the mcp-sign-in requirement "An open MCP card blocks the composer".
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:16:45Z

---

Closed in the 2026-12-13 backlog trim: merged into TASK-350, which now carries this task's full text in its notes.

---
<!-- COMMENTS:END -->
