---
id: TASK-462
title: 'Phone demo: Run sheet and More actions drop the demo''s synchronous answer'
status: To Do
assignee: []
created_date: '2026-12-23T17:40:16Z'
labels: []
dependencies: []
parent_task_id: TASK-473
priority: low
type: bug
ordinal: 611000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
From review of PR #228 (change phone-thread-model-and-header-taps). In crates/pi-remote-core, Core::transmit answers the in-core demo synchronously before run_menu / header.pending is set. So the demo Run sheet stays in its loading state instead of showing 'The demo has no scripts.', and a More action (e.g. rename) drops its 'The demo cannot change projects.' refusal and leaves a pending command that never clears for that project.

Fix: set pending state before the demo answers, or queue the demo answer. Add a core test for both.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Demo Run sheet shows the demo's no-scripts line instead of loading
- [ ] #2 A demo More action shows its refusal and clears the project's pending state
<!-- AC:END -->
