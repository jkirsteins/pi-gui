---
id: TASK-79
title: >-
  Report to pi: `pi mcp login -- -h` prints help instead of signing in to a
  server named -h
status: To Do
assignee: []
created_date: '2026-12-06T12:58:28Z'
updated_date: '2026-12-13T17:27:33Z'
labels:
  - mcp
  - upstream
dependencies: []
priority: low
type: chore
ordinal: 78000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while verifying mcp-sign-in-ui (PR #6). pi-gui passes the server name after `--` to `pi mcp login` and `pi mcp logout`, so a name is never read as an option. pi 1.8.0 checks `args.includes("-h")` and `--help` before handling `--` (dist/extensions/mcp/cli.js:154), so a server named `-h` or `--help` prints the usage and exits 0. pi-gui is not harmed: no shell runs, and the row just stays needing sign-in. It is still a pi argument-parsing bug worth reporting upstream.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 An issue is filed with pi with the reproduction `pi mcp login -- -h` and the expected behaviour
- [ ] #2 The issue link is added to this task
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:27:33Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
