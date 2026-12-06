---
id: TASK-58
title: >-
  Auto-title fails for threads on extension-registered providers (e.g.
  claude-bridge)
status: In Progress
assignee: []
created_date: '2026-12-06T09:53:16Z'
updated_date: '2026-12-06T10:24:55Z'
labels:
  - desktop
  - threads
  - pi-sdk-driver
dependencies: []
references:
  - packages/pi-sdk-driver/src/thread-title-generator.ts
  - apps/desktop/electron/workspace/app-store-worktree.ts
priority: medium
type: bug
ordinal: 58000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
New threads started with a prompt keep the "New thread" placeholder title when the thread's model comes from a provider registered by an extension, such as `claude-bridge` from `npm:pi-claude-bridge` (the user's default in ~/.pi/agent/settings.json).

Cause: `startThread` in apps/desktop/electron/workspace/app-store-worktree.ts calls `generateAndApplyAutoTitle` with the thread's initial model. `generateThreadTitle` in packages/pi-sdk-driver/src/thread-title-generator.ts builds its own ModelRuntime with an empty resource loader (no extensions), so extension-registered providers are never registered. `modelRuntime.getModel("claude-bridge", ...)` returns undefined and the generator returns null. The app only logs a console warning ("auto-title skipped ... generation returned empty"), so the user sees nothing.

Observed 2026-12-06: three threads on claude-bridge/claude-opus-5-5 all stayed "New thread". Earlier claude-bridge lead threads only got names from the lifecycle plugin after task_name was set, not from auto-title.

Fix options: fall back to a model the title runtime can use (e.g. a small built-in provider model with valid auth) when the selected model is unavailable, or make extension-registered providers available to the title generator. Also consider making a dropped title visible beyond the console.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A new thread started with a prompt on an extension-registered provider model (e.g. claude-bridge) gets a generated title instead of "New thread"
- [ ] #2 A new thread on a built-in provider model still gets a generated title as before
- [ ] #3 When no usable model exists for title generation, the reason is surfaced and the thread keeps the placeholder without errors
- [ ] #4 Covered by a test in pi-sdk-driver or desktop tests and verified on the real Electron surface
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
OpenSpec change: auto-title-fallback-model (openspec/changes/auto-title-fallback-model/ on branch pi/implement-task-58-282ffe, PR https://github.com/jkirsteins/pi-gui/pull/4, base jk).

Approach (user chose the simple option): if the thread's model is unknown to the title runtime or has no credentials, write the title with the first credentialed model from anthropic/claude-haiku-5-5, openai/gpt-5.4-mini, google/gemini-flash-latest, github-copilot/claude-haiku-5.5 (thinking off). With no usable model, return null and log one warning "no usable title model" naming the selected model (log only, no UI notice). Title guidance moves to packages/pi-sdk-driver/src/thread-title-prompt.ts so it can be tuned under version control.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-06: Implementer reports all 8 spec scenarios passing and pnpm check green (last commit 64758467). Independent verification in progress.
<!-- SECTION:NOTES:END -->
