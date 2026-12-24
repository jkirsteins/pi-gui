---
id: TASK-473.10
title: 'Phone: render only what changed, off the main actor'
status: To Do
assignee: []
created_date: '2026-12-24T10:07:49Z'
labels:
  - ios
  - remote
  - performance
dependencies: []
parent_task_id: TASK-473
priority: medium
type: enhancement
ordinal: 647000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: every non-quiet event, including every socket frame, triggers render() (crates/pi-remote-core/src/app.rs); view() rebuilds all items, a duplicate entries list, projects and images; CoreShell.publishView (apps/ios/Pi/CoreShell.swift) bincode-decodes the full ViewModel and deep-compares it on @MainActor; refresh_blocks re-parses the streaming message's markdown each tick. The desktop pushes up to every 50 ms. Likely cause of jank while text streams. Hypothesis on cost: measure first.
Scope: measure publishView and view() with a 50-entry fixture, then render only on model change, drop unused duplicate data, and move decoding off the main actor.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A benchmark of view() and publishView with a 50-entry streaming fixture exists and records the before and after numbers
- [ ] #2 An event that changes nothing visible produces no render
<!-- AC:END -->
