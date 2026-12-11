---
id: TASK-321
title: Two-pane Changes tab opens on the first change instead of the reason
status: To Do
assignee: []
created_date: '2026-12-11T08:04:27Z'
labels:
  - lifecycle
  - approval-card
dependencies:
  - TASK-297
references:
  - apps/desktop/src/features/extensions/tab-outline.tsx
  - plugins/lifecycle/src/design-changes.ts
priority: low
type: enhancement
ordinal: 343000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from TASK-297 (PR #74, change `rework-approval-delta`). The re-approval card's "Changes" tab has a first outline group "Why it changes" with the lead's reason. In the Two panes layout, the card initially selects the first requirement item (apps/desktop/src/features/extensions/tab-outline.tsx:142), which is the first changed requirement, so the reason is hidden until the user clicks it. The folded layout shows it at the top. Consider selecting or always showing the reason first in Two panes. The approved scenario did not specify the initial selection.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 In the Two panes layout the re-approval reason is visible without a click when the Changes tab opens
<!-- AC:END -->
