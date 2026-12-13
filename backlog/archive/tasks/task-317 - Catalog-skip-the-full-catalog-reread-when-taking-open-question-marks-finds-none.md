---
id: TASK-317
title: >-
  Catalog: skip the full catalog reread when taking open-question marks finds
  none
status: To Do
assignee: []
created_date: '2026-12-10T23:21:09Z'
updated_date: '2026-12-13T17:36:16Z'
labels:
  - performance
  - question-cards
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/81
  - TASK-280
priority: low
type: enhancement
ordinal: 338000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From the review of PR #81 (TASK-280, OpenSpec change reask-cards-after-restart), NOTE finding at packages/catalogs/src/node/json-catalog-store.ts:218.

At launch, pi-gui takes the open-question marks from catalogs.json (takeOpenQuestions) to re-ask cards cut off by a quit, kill or crash. When there are no marks, the take avoids a write but still rereads and decodes the whole catalog, although initialize just listed it. So the design's claim that the startup read costs nothing extra is not quite right.

Measured by the reviewer on a synthetic 699,279-byte, 428-thread catalog: empty take 0.15 ms median (0.41 ms p95) vs 0.01 ms for a cached list; marked take 10.63 ms; marking and clearing a mark 10.30 and 11.01 ms median. Small cost, so it was not a blocker.

Possible fix: answer an empty take from the already-loaded catalog, and reread only when the cached copy has marks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 At launch with no open-question marks in the catalog, taking the marks reads no catalog file from disk
- [ ] #2 A take with marks still returns and clears them in one write
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:36:16Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
