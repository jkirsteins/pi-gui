---
id: TASK-468
title: >-
  Fix PillView model-mark doc comment: unknown providers get Generic, not no
  mark
status: To Do
assignee: []
created_date: '2026-12-23T23:03:54Z'
labels: []
dependencies: []
priority: low
type: docs
ordinal: 621000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #234 (change phone-pill-model-mark, phone pill model marks). The doc comment on the model mark field of `PillView` in crates/pi-remote-core/src/view.rs (around line 474) says unknown providers get no mark. In fact an unrecognized provider id maps to `Generic`; only a missing provider gets no mark. Reword the comment to match the behaviour.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The PillView model mark doc comment says unknown provider ids get the generic mark and a missing provider gets no mark
<!-- AC:END -->
