---
id: TASK-109
title: Harden and dedupe CSS color parsing in sidebar stage badge tests
status: To Do
assignee: []
created_date: '2026-12-06T16:56:20Z'
updated_date: '2026-12-13T17:28:20Z'
labels:
  - sidebar
  - tests
dependencies: []
references:
  - apps/desktop/tests/core/sidebar-stage-badge.spec.ts
priority: low
type: chore
ordinal: 109000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review notes from PR #13 (change sidebar-done-pill, TASK-108).

1. The color parsers in apps/desktop/tests/core/sidebar-stage-badge.spec.ts match numbers with `/[\d.]+/`, which ignores minus signs and exponent notation (e.g. `-0.01` or `1e-5` in `color(srgb ...)` output). Harmless for current in-gamut colors, but would misparse out-of-gamut values.
2. The same parse logic exists twice: `cssChannels` (Node side) and the in-page `parse` inside `sampleBadge`. Consolidate into one implementation (e.g. pass a serialized function or return raw strings from the page and parse in Node).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 One color parser is used by all tests in sidebar-stage-badge.spec.ts
- [ ] #2 The parser handles negative numbers and exponent notation in rgb()/rgba()/color(srgb ...) values
- [ ] #3 All sidebar-stage-badge core tests still pass
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:28:20Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
