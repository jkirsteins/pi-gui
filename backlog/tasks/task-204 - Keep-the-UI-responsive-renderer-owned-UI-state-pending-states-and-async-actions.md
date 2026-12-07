---
id: TASK-204
title: >-
  Keep the UI responsive: renderer-owned UI state, pending states and async
  actions
status: To Do
assignee: []
created_date: '2026-12-07T10:49:31Z'
updated_date: '2026-12-07T13:12:03Z'
labels:
  - desktop
  - renderer
  - performance
  - ux
dependencies: []
references:
  - apps/desktop/src/app/desktop-app-state.ts
  - apps/desktop/src/app/App.tsx
  - apps/desktop/electron/preload.ts
  - apps/desktop/electron/ipc/register-desktop-ipc.ts
  - >-
    backlog/tasks/task-219 -
    Epic-workflow-run-a-backlog-parent-tasks-dependency-graph-as-parallel-task-leads-shown-as-its-own-kind-of-thread.md
priority: high
type: feature
ordinal: 201000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's base requirement is that the UI is always responsive, and always tells the user what is going on ("working...", "pending", "please wait") when something takes time. Starting an action should never look like nothing happened, and should never wait on synchronous logic before the UI reacts. Preferred pattern: react immediately, disable the control and show progress while the work runs in the background, then show the result or an inline error. Not: leave the button enabled and do the work synchronously.

Companion to TASK-147 (moving the pi runtime and extensions out of Electron's main process). TASK-147 makes main less busy. This task fixes how the renderer talks to main, so a slow main (git, file reads, any of the ~118 IPC handlers, or pi itself until TASK-147 lands) never makes the UI look dead. The two can land in any order; this one helps on its own.

What the code does today (checked 2026-12-07):
- Almost every renderer action goes through updateSnapshot() (apps/desktop/src/app/desktop-app-state.ts:556). It calls main over IPC, waits, and only then applies the full DesktopAppState snapshot main returns.
- Even pure UI changes go this way. Example: opening Settings is api.setActiveView("settings") (App.tsx:468). The view changes only after main answers.
- There is no pending state. While main works, a click shows nothing, the control stays enabled, and it can be clicked again.
- readClipboardImage uses ipcRenderer.sendSync (electron/preload.ts:601), which blocks the renderer until main answers.
- React's useTransition / useActionState / useOptimistic are not used anywhere.

Direction (state of the art UI/logic separation, to be decided in an OpenSpec change):
- UI-owned state lives in the renderer and changes instantly: active view, selection, panels open/closed, drafts, scroll. Main is told (fire-and-forget or async persist), not asked first.
- Domain state stays owned by main / the pi runtime and flows to the renderer as events or snapshots; the renderer never blocks on it to render.
- Every user action has an explicit lifecycle: idle -> pending -> success | error. While pending, the control is disabled (or the action is de-duplicated), shows a spinner or progress text, and errors show inline next to it. One shared hook or helper for this, not ad hoc per button.
- Optimistic updates with rollback where safe (rename, archive, select thread).
- Pending indicators appear only after a short delay (for example 150 ms) to avoid flicker; long work shows progress text ("Starting thread...", "Loading history...").
- No synchronous IPC from the renderer. IPC handlers in main do no blocking work.
- A regression check that slows main on purpose (for example a test hook that adds latency to IPC handlers) and asserts the UI still reacts and shows pending states.

Open questions: which actions are safe to apply optimistically; how to split DesktopAppState into renderer-owned and main-owned parts without a big-bang rewrite; whether to adopt a small store (for example useSyncExternalStore-based) for renderer-owned state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Switching view, selecting a thread and opening or closing panels update the UI without waiting for an IPC round-trip to main
- [ ] #2 Every user action that calls main shows a pending state (control disabled or de-duplicated, spinner or progress text) after a short delay, and shows failures inline
- [ ] #3 Clicking an action twice while it is pending runs it once
- [ ] #4 The renderer makes no synchronous IPC calls (no ipcRenderer.sendSync)
- [ ] #5 With main slowed on purpose by a test hook (for example 2 s added to every IPC handler), a desktop test shows the UI still reacts to input and shows pending states for the slowed actions
- [ ] #6 Existing desktop flows still work on the real Electron surface: send, stream, stop, thread switching, settings, drafts and restart
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Umbrella task (decided 2026-12-07). Work is split into subtasks TASK-204.1 to TASK-204.9, each the smallest change that still adds value, each with its own OpenSpec change and pull request. TASK-204.2 (foundation: shared action helper, slow-main test hook, thread and workspace menu migration) goes first; TASK-204.1 (async clipboard) is independent; TASK-204.9 closes the umbrella.

Suggested 2026-12-07 as the pilot epic for TASK-219 (epic workflow): its 11 subtasks form 3 waves (204.1, 204.2, 204.10, 204.11 in parallel; then 204.3 to 204.8 after 204.2; then 204.9 last).
<!-- SECTION:NOTES:END -->
