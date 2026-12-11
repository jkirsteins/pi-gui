---
id: TASK-204.1
title: >-
  Responsive UI: no synchronous IPC from the renderer (async clipboard image
  read)
status: In Progress
assignee: []
created_date: '2026-12-07T11:14:48Z'
updated_date: '2026-12-11T13:51:30Z'
labels:
  - desktop
  - renderer
  - performance
dependencies: []
references:
  - apps/desktop/electron/preload.ts
  - apps/desktop/src/features/conversation/composer-attachments.ts
parent_task_id: TASK-281
priority: medium
type: enhancement
ordinal: 202000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Subtask of TASK-204. Independent of the other subtasks.

readClipboardImage uses ipcRenderer.sendSync (apps/desktop/electron/preload.ts:601), which blocks the renderer until main answers. Make it async (ipcRenderer.invoke) and update the paste paths in use-session-composer.tsx and use-new-thread-controller.tsx (via composer-attachments.ts). Paste of images and text must keep working.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The renderer and preload make no ipcRenderer.sendSync calls, enforced by an automated check
- [ ] #2 Pasting an image into the thread composer and the new-thread composer still attaches it
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: remove-renderer-sync-clipboard-read. Decision (workflow user): remove the renderer's sync clipboard image read instead of making it async; main's before-input-event Cmd/Ctrl+V path stays the only clipboard image read.
<!-- SECTION:NOTES:END -->
