---
id: TASK-388
title: 'Question cards: options with the same label tick together'
status: To Do
assignee: []
created_date: '2026-12-15T00:17:46Z'
labels:
  - desktop
  - ux
dependencies: []
references:
  - apps/desktop/src/features/extensions/question-card.tsx
priority: low
type: bug
ordinal: 469000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review finding from PR #140 (TASK-342, change cards-toggle-options-and-approved-done), withdrawn there as non-blocking. ctx.ui.select forwards duplicate option labels without deduplicating them, and apps/desktop/src/features/extensions/question-card.tsx identifies the ticked row by label. So if an extension passes two options with the same label, one click shows both rows as ticked (aria-checked=true). There is no wrong answer, because select returns only the label and both rows give the same result. ask_user already refuses repeated options, and no lifecycle card repeats a label. The fix is to key the tick by row index, or to deduplicate labels before rendering.

Related tasks: TASK-342
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A select with two options of the same label ticks only the clicked row
- [ ] #2 A unit or e2e test covers the duplicate-label case
<!-- AC:END -->
