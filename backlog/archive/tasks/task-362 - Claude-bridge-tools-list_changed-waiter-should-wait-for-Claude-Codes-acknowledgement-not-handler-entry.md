---
id: TASK-362
title: >-
  Claude bridge: tools/list_changed waiter should wait for Claude Code's
  acknowledgement, not handler entry
status: To Do
assignee: []
created_date: '2026-12-13T09:45:22Z'
updated_date: '2026-12-13T17:37:47Z'
labels:
  - claude-bridge
  - tools
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/121
  - patches/pi-claude-bridge@0.13.2.patch
priority: low
type: enhancement
ordinal: 437000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #121 (change fix-bridge-deferred-tools, TASK-104). In patches/pi-claude-bridge@0.13.2.patch (~line 150), after sending tools/list_changed the bridge waits until its tools/list handler is entered, then delivers tool results. That is a useful sync point for the pinned Agent SDK, but it is not a client acknowledgement that Claude Code applied the new list. When Claude Code never re-lists, the path falls through after the 5 s cap (5002 ms measured in an in-memory MCP probe), adding latency to that turn. Consider a stronger sync signal, or a shorter cap, if a future SDK changes the ordering.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The bridge delivers tool results after a tool-set change only once Claude Code has applied the new tool list, or the documented fallback wait is justified with a measurement
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:37:47Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
