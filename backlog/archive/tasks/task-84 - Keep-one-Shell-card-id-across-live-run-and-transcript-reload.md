---
id: TASK-84
title: Keep one Shell card id across live run and transcript reload
status: To Do
assignee: []
created_date: '2026-12-06T13:19:06Z'
updated_date: '2026-12-13T17:27:39Z'
labels:
  - timeline
  - shell-commands
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/8
  - packages/pi-sdk-driver/src/session-supervisor.ts
priority: low
type: enhancement
ordinal: 83000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #8 (OpenSpec change composer-shell-commands). A live Shell item keeps the id `shell-live:<runId>` after pi records it, and links to the session entry only through sourceMessageId. A later full transcript reload (getTranscript, thread switch) returns the entry id instead, so the row's id changes once per command and the timeline row is remounted. Harmless today because upsertShell matches either id, but it is the kind of identity drift the timeline otherwise avoids.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A Shell card has the same row id while running, after it finishes, and after a thread switch or transcript reload
- [ ] #2 A test asserts the id is stable across those three points
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:27:39Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
