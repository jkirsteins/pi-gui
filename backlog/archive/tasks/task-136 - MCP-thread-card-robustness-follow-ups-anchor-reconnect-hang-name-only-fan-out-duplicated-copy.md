---
id: TASK-136
title: >-
  MCP thread card: robustness follow-ups (anchor, reconnect hang, name-only
  fan-out, duplicated copy)
status: To Do
assignee: []
created_date: '2026-12-06T19:07:09Z'
updated_date: '2026-12-13T17:29:23Z'
labels:
  - mcp
  - desktop
dependencies: []
references:
  - >-
    backlog/tasks/task-350 -
    Rethink-MCP-add-and-sign-in-UX-from-first-principles-finish-setup-where-it-started-never-in-an-unrelated-thread.md
priority: low
type: chore
ordinal: 136000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #14 (mcp-inline-sign-in-card), all in apps/desktop/electron/mcp/mcp-thread-cards.ts:

1. Line 181: a card created while the transcript was not loaded (anchor "pending") gets its anchor only at the first publish with a loaded transcript. For a thread nobody opens for a while (a child thread or scheduled task), that can be many turns later, so the card lands after items added since the warning.
2. Lines 337-350: reconnects in one thread are serialized, and the 5 s REPORT_WAIT_MS starts only after runCommand returns. A `/mcp reconnect` that hangs inside pi holds every later reconnect for that thread, including the sign-in fan-out, with the row stuck on "checking". Consider an overall timeout.
3. Line 367 (seesServer, used at 225 and 265): the fan-out for a global server runs `/mcp reconnect <name>` in other folders' threads by name only, even where a project server with the same name shadows the global one.
4. Line 81: MCP_SEND_BLOCKED_MESSAGE duplicates the English `mcpCard.composerBlocked` copy, and the main-process error is English only. Use a single source.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-12: TASK-350 (High) may change when and where MCP thread cards appear at all. Check it before working on these follow-ups; some may become moot.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:29:23Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
