---
id: TASK-223
title: 'Sidebar model mark: pin the OpenAI mark color to --text-strong in the e2e test'
status: To Do
assignee: []
created_date: '2026-12-07T13:40:23Z'
updated_date: '2026-12-13T17:33:33Z'
labels:
  - desktop
  - sidebar
  - tests
dependencies: []
priority: low
type: task
ordinal: 230000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #51 (change sidebar-model-mark-logos). The OpenAI mark on child thread rows is meant to use `var(--text-strong)`. The color check in apps/desktop/tests/core/sidebar-model-mark.spec.ts only tests luminance thresholds (< 0.2 light, > 0.6 dark). A reviewer probe swapped in `--text` and the check still passed. Compare the computed fill to a `--text-strong` reference element instead.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The sidebar-model-mark e2e color check fails when the OpenAI mark uses any color other than var(--text-strong), in light and dark theme
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:33:33Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
