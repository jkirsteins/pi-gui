---
id: TASK-195
title: >-
  Session catalog model provider: stale cache key, unbounded reads, lost on
  persistSnapshot
status: To Do
assignee: []
created_date: '2026-12-06T23:51:55Z'
updated_date: '2026-12-13T17:32:46Z'
labels:
  - desktop
  - sidebar
dependencies: []
priority: low
type: bug
ordinal: 192000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from PR #40 (openspec change openai-reviewer-draft-until-reviewed), which carries the last `model_change` provider in the session catalog for the sidebar model mark.

1. packages/pi-sdk-driver/src/session-supervisor.ts:535 keys the provider cache on `info.modified`, which is the newest message timestamp, not the file's mtime and size as the design said. A model change with no message after it leaves the cached provider stale until the next message or a restart. No visible case today, because the live session config takes priority.
2. session-supervisor.ts:531-539,3530: each sync reads every changed session file in full with `Promise.all`, with no concurrency limit, on top of SessionManager.list's own read. On the first sync that means all of a workspace's session files at once. `modelProviderCache` never drops entries for deleted sessions.
3. session-supervisor.ts:3394: `persistSnapshot` rewrites the catalog entry without `provider`, so a session that ran loses its catalog provider until the next sync.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The provider cache is keyed on file mtime and size, so a model_change with no later message updates the mark after the next sync
- [ ] #2 Provider reads at sync have bounded concurrency or read only the file tail, and cache entries for deleted sessions are dropped
- [ ] #3 persistSnapshot keeps the catalog entry's provider
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:32:46Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
