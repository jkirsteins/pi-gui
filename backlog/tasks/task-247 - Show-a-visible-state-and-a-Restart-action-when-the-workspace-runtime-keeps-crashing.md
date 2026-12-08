---
id: TASK-247
title: >-
  Show a visible state and a Restart action when the workspace runtime keeps
  crashing
status: To Do
assignee: []
created_date: '2026-12-08T15:37:27Z'
labels:
  - desktop
  - runtime
  - ux
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/49
  - openspec/changes/pi-runtime-process/specs/runtime-recovery/spec.md
priority: medium
type: bug
ordinal: 256000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: TASK-147 (PR #49) runs Settings work (model lists, MCP status, skills, extension lists) in a shared "workspace runtime" process. Like thread families, it has a crash-loop guard: after 3 crashes in a row it is not restarted. Thread families then show "The pi runtime keeps crashing" with a Restart button, but the workspace runtime has no such status or button. Once its guard trips, Settings stays broken with no explanation until the user quits and reopens the app. Found in review fix round 1 of PR #49 (finding 6).

This goes against the user's rule for responsiveness: a wait or failure is acceptable only when the UI says so; it must never look silently broken.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the workspace runtime's crash-loop guard trips, the places that depend on it (Settings model, MCP, skill and extension lists) show that the pi runtime keeps crashing, instead of empty or stale content
- [ ] #2 A Restart action starts the workspace runtime again and resets its crash count, without restarting the app
- [ ] #3 A test that crashes the workspace runtime repeatedly checks the visible state and that Restart recovers Settings
<!-- AC:END -->
