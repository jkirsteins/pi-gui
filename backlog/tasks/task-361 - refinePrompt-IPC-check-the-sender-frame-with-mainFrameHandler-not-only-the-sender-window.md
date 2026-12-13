---
id: TASK-361
title: >-
  refinePrompt IPC: check the sender frame with mainFrameHandler, not only the
  sender window
status: To Do
assignee: []
created_date: '2026-12-13T09:17:57Z'
labels:
  - desktop
  - security
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/120
  - apps/desktop/electron/ipc/register-desktop-ipc.ts
priority: low
type: enhancement
ordinal: 436000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: defense in depth for an IPC call that spends provider credentials. The "Refine prompt" button in the new-thread composer (OpenSpec change new-thread-prompt-refine, PR #120) added a `refinePrompt` IPC handler in `apps/desktop/electron/ipc/register-desktop-ipc.ts` (around line 448). The preload exposes one narrow, typed method. But the main-process handler is registered with the legacy raw-handler pattern and checks only the sender window, not the sender frame. The reviewer of PR #120 found no current path from a subframe to the preload, so this is not an active bug.

The repository already has a `mainFrameHandler` helper that also checks the frame. New authenticated provider calls should use it instead of growing the raw-handler pattern.

Source: review NOTE on PR #120 (https://github.com/jkirsteins/pi-gui/pull/120).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The refinePrompt IPC handler is registered through mainFrameHandler and refuses calls that do not come from the window's main frame
- [ ] #2 A test shows a refinePrompt call from a non-main frame is refused while a call from the main frame still works
<!-- AC:END -->
