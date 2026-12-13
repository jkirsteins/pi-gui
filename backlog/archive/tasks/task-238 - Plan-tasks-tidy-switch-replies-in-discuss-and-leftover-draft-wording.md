---
id: TASK-238
title: 'Plan tasks: tidy switch replies in discuss and leftover-draft wording'
status: To Do
assignee: []
created_date: '2026-12-07T22:31:57Z'
updated_date: '2026-12-13T17:34:25Z'
labels:
  - lifecycle
  - plugin
dependencies: []
priority: low
type: chore
ordinal: 245000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: review notes on PR #54 (plan-tasks). (1) When switch_task_kind runs in discuss, its reply suggests next calls that are not valid from discuss (the normal discuss flow recovers, but the hint is wrong). (2) The task-kind spec says leftover drafts block no gate, while the shared pushed-work gate at build -> pr still needs a clean tree, so an uncommitted leftover draft does block there. Align the wording with that; do not add draft-specific machinery.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 switch_task_kind replies in discuss suggest only calls that are valid from discuss
- [ ] #2 The task-kind wording about leftover drafts matches the clean-tree rule of the pushed-work gate
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: backlog trim 2026-12-13
created: 2026-12-13T17:34:25Z

---

Closed in the 2026-12-13 backlog trim: a small, non-blocking review note (test strength, comment, style or a rare edge case) with no reported user impact. Restore it if it starts to bite.

---
<!-- COMMENTS:END -->
