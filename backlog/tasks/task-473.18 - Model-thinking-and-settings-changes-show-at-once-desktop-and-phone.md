---
id: TASK-473.18
title: Model, thinking and settings changes show at once (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-26T03:54:01Z'
updated_date: '2026-12-29T02:20:28Z'
labels:
  - desktop
  - ios
  - ux
dependencies:
  - TASK-473.17
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 671000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why (2026-12-26 follow-up audit, helper thread 750ae547):
- Desktop model and thinking pickers and the /model slash command pass no optimistic patch (use-app-actions.ts:56-87, use-slash-menu.tsx:389-416); the chip keeps the old model, then spins. Main may open the session first (session-supervisor.ts:2299).
- Phone: a model pick marks the composer pending and disables picking until the desktop answers (pi-remote-core app.rs:1121, :466); the chip reads the mirror (ComposerBar.swift:101). Possible flip back to the old model if the command result arrives before the state change.
- Desktop settings switches that reload the runtime (skills, extensions, skill commands, MCP servers, code mode, phone access, default model and thinking, enabled models, model scope) show main's value and stay disabled for seconds (settings-general-section.tsx:90-95, app-store.ts:3230-3260). Only theme, color preset, transparency and notifications are optimistic. TASK-391 covers only blocked saves.
Scope: one shared optimistic setting/selection mechanism in the shared client core (TASK-473.17): the new value shows at once, the reload runs in the background, a failure restores the old value with an inline error.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With the change held, the model and thinking chips show the new value within 150 ms on desktop and phone, and the composer stays usable
- [ ] #2 With setSkillEnabled held for 2 s, the switch flips within 150 ms
- [ ] #3 A failed change restores the old value with an inline error
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: instant-model-thinking-settings. Workflow chose one new shared pending-value mechanism in the shared Rust client core (over reusing the desktop TS optimistic patches).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #295: https://github.com/jkirsteins/pi-gui/pull/295
<!-- SECTION:FINAL_SUMMARY:END -->
