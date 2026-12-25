---
id: TASK-473.8
title: 'Desktop: instant thread switch from a renderer cache of transcripts and drafts'
status: To Do
assignee: []
created_date: '2026-12-24T10:07:49Z'
labels:
  - desktop
  - ux
dependencies: []
parent_task_id: TASK-473
priority: medium
type: enhancement
ordinal: 645000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: on a thread switch the composer is inert (composer-panel.tsx inert={loadingThread}) and the transcript shows a skeleton until selectSession returns through the serialized window queue (register-desktop-ipc.ts), which also returns a full structuredClone. A long queued action, such as a slash command, blocks the switch; keys typed right after the click are lost. TASK-281.27 (instant drafts on switch) and TASK-457 (draft dropped right after a thread opens) move under this epic and are part of the same flow.
Scope: keep recently viewed transcripts and drafts in the renderer, show them at once on switch, accept typing immediately, reconcile with main's answer; run selectSession outside the window queue.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 With main delayed by 2 s, switching to a recently viewed thread shows its transcript and draft at once and accepts typing
- [ ] #2 Text typed straight after the switch is kept
<!-- AC:END -->
