---
id: TASK-267
title: Two-pane spec outline never gives two list entries the same React key
status: To Do
assignee: []
created_date: '2026-12-09T11:04:51Z'
labels:
  - desktop
  - approval-card
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/60
priority: low
type: bug
ordinal: 276000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the approval card's two-pane spec layout (apps/desktop/src/features/extensions/tab-outline.tsx, OutlinePanes, added in PR #60 / change approval-card-requirements-view), a capability without requirements is rendered as a standalone option next to group wrappers in the same list box. The standalone option is keyed by its option index and the group wrapper by its group index, so they share one numeric key namespace. For groups with item counts [2, 0, 1], the standalone option and the third group wrapper both get key 2. React then warns about duplicate keys and may reuse the wrong element on update. Found as a review NOTE on PR #60; no visible failure was reproduced.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every child of the two-pane requirements list has a key unique among its siblings for any mix of groups with and without requirements
- [ ] #2 A test with group item counts [2, 0, 1] renders the list without a React duplicate-key warning
<!-- AC:END -->
