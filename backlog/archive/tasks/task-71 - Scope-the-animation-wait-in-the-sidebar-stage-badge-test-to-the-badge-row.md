---
id: TASK-71
title: Scope the animation wait in the sidebar stage badge test to the badge row
status: To Do
assignee: []
created_date: '2026-12-06T11:28:58Z'
updated_date: '2026-12-13T17:26:58Z'
labels:
  - desktop
  - tests
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/5
  - apps/desktop/tests/core/sidebar-stage-badge.spec.ts
priority: low
type: chore
ordinal: 70000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note on PR #5 (change fix-stage-badge-contrast). apps/desktop/tests/core/sidebar-stage-badge.spec.ts:72-74 waits for every animation in the document (`Promise.all(document.getAnimations().map(a => a.finished))`) before reading colors. If any infinite animation is running, that promise never resolves and the test hangs until timeout. One concrete case: selecting a row whose transcript is not loaded yet renders TranscriptSkeleton, whose `.skeleton-line` runs `skeleton-shimmer` infinitely (apps/desktop/src/styles/timeline.css:658). This was not reproduced in about 30 runs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The test waits only on animations of the badge's session row (or the badge itself), not every animation in the document
- [ ] #2 The test still passes repeatedly (for example 10 sequential runs of test:core:sidebar-stage-badge)
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:26:58Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
