---
id: TASK-379
title: 'FFI scenario: state the empty-storage startup step before StartDemo'
status: To Do
assignee: []
created_date: '2026-12-14T14:53:25Z'
labels:
  - remote
  - rust
  - review-note
dependencies: []
priority: low
type: docs
ordinal: 460000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from PR #137 (TASK-360.7, change remote-client-core). The scenario "A shell drives the core through the FFI object" does not say that the shell first sends Start and answers the storage Load with no credentials. Decision 4 accepts StartDemo only in Unpaired or Revoked, so the test in crates/pi-remote-core/tests/ffi.rs does this setup. State the setup in the scenario so a fresh core cannot be read as allowed to skip storage.

Related tasks: TASK-360.7 (source, PR #137), TASK-360 (epic).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The FFI scenario names the Start event and the empty storage Load answer before StartDemo, and its check still passes
<!-- AC:END -->
