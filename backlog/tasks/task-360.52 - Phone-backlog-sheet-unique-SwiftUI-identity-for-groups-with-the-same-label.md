---
id: TASK-360.52
title: 'Phone backlog sheet: unique SwiftUI identity for groups with the same label'
status: To Do
assignee: []
created_date: '2026-12-24T16:30:39Z'
labels:
  - ios
dependencies: []
parent_task_id: TASK-360
type: bug
ordinal: 651000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in the review of PR #242 (iOS backlog viewer, change ios-backlog-viewer).

`apps/ios/Pi/Views/BacklogSheet.swift` (around line 62) uses the group key as the SwiftUI `ForEach` identity. When grouping by milestone, a real milestone can be named `No milestone`, and then the core emits two groups with the same label/key (the approved parity fixture's milestone case has this). Duplicate identities in SwiftUI can cause wrong or missing rows. The desktop and Rust outputs agree, and no visible failure was reproduced on a simulator.

Fix: give each group a unique identity (for example its index, or a key that tells the real milestone from the empty group), and add a test that proves two such groups render separately.

Related tasks: TASK-360 (iOS companion app epic).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A milestone named 'No milestone' and tasks without a milestone show as two separate groups on the phone, each with its own tasks
<!-- AC:END -->
