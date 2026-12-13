---
id: TASK-134
title: 'MCP thread card: refresh folder status when a card is created'
status: To Do
assignee: []
created_date: '2026-12-06T19:07:09Z'
updated_date: '2026-12-13T17:29:16Z'
labels:
  - mcp
  - desktop
dependencies: []
priority: medium
type: bug
ordinal: 134000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #14 (mcp-inline-sign-in-card). apps/desktop/electron/mcp/mcp-thread-cards.ts:418 (rowState): a needs-auth row reads "connected" from the folder's cached McpStatusOwner status, and acceptWarning (line 98) does not refresh that status. If the cached status is stale and says connected, for example because a token was valid when the status was read and has since expired, a new thread's card shows the server as connected and resolved at once. pi's warning is then effectively hidden: no toast and no block.

Fix options: refresh the folder status in acceptWarning, or trust pi's report until a status read newer than the warning says the server is connected.
<!-- SECTION:DESCRIPTION:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:29:16Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
