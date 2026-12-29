---
id: TASK-473.10
title: Render only what changed (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-27T17:07:23Z'
labels:
  - ios
  - remote
  - performance
dependencies:
  - TASK-473.17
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

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-26 reshape: Covers the desktop and the phone with the same code in the shared client core (TASK-473.17), as the user decided on 2026-12-26. No subtask merges with only one surface done.

2026-12-27: Picked up as OpenSpec change render-only-what-changed. Scope decided in the workflow thread: fix the phone render path (pi-remote-core view/render + iOS CoreShell), and benchmark the desktop transcript patch path; fix the desktop only if the numbers show a real cost.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #283: https://github.com/jkirsteins/pi-gui/pull/283
<!-- SECTION:FINAL_SUMMARY:END -->
