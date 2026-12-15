---
id: TASK-377
title: 'Open-thread scenario text: say entries 20 to 60 after the first older page'
status: To Do
assignee: []
created_date: '2026-12-14T14:53:10Z'
labels:
  - remote
  - rust
  - review-note
dependencies: []
priority: low
type: docs
ordinal: 458000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #137 (TASK-360.7, change remote-client-core). The scenario "An open thread streams new entries and pages older ones" in openspec/specs/remote-client-core/spec.md (after archive) says the view shows entries 20 to 59 after the first older page is put in front. Entry 60 was already appended by a streaming change at that point, so the test in crates/pi-remote-core/tests/mirror.rs correctly asserts 20 to 60 (and 0 to 60 at the end). Align the scenario text with the test.

Related tasks: TASK-360.7 (source, PR #137), TASK-360 (epic).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The open-thread scenario text names the entries the test asserts (20 to 60, then 0 to 60), and its check still passes
<!-- AC:END -->
