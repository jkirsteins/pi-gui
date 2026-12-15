---
id: TASK-390
title: Align the desktop-remote-bridge spec text on device registry persistence
status: To Do
assignee: []
created_date: '2026-12-15T08:58:33Z'
labels:
  - remote
  - desktop
  - openspec
dependencies: []
priority: low
type: docs
ordinal: 471000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from TASK-360.4 (PR #148). The crash requirement of the `desktop-remote-bridge` spec (spec.md around line 122, merged into openspec/specs/desktop-remote-bridge on archive) says restarting the app keeps the device registry. The approved design (design.md around line 261) defers saving the registry to TASK-360.6: the registry lives only in main's memory, survives a bridge crash but not an app restart, and the crash scenario checks only an off/on cycle. Fix the requirement wording to match, or make it true when TASK-360.6 adds the saved registry.

Related tasks: TASK-360.4, TASK-360.6
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The desktop-remote-bridge spec no longer promises a saved device registry across an app restart unless the code saves it
<!-- AC:END -->
