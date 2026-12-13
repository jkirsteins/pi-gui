---
id: TASK-159
title: Show a question's context on confirm cards that also have tabs
status: To Do
assignee: []
created_date: '2026-12-06T21:32:30Z'
updated_date: '2026-12-13T17:30:24Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/32
  - apps/desktop/src/features/extensions/question-card.tsx
priority: low
type: enhancement
ordinal: 157000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review note from PR #32 (question-context). In apps/desktop/src/features/extensions/question-card.tsx (around line 70), a confirm card that has design-gate tabs draws only the tabs. Any context in the lines after the title's first line is not shown. No caller does this today: the design gate's title is one line. But a future caller that sends a multi-line confirm title together with tabs would lose its context silently.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A confirm with tabs and a multi-line title shows the context lines above or alongside the tabs
- [ ] #2 An e2e test in apps/desktop/tests/core/question-cards.spec.ts covers a confirm with tabs and a multi-line title
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:30:24Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
