---
id: TASK-275
title: 'Renderer: stop re-handling and re-rendering the full app state on every push'
status: To Do
assignee: []
created_date: '2026-12-09T17:21:04Z'
labels:
  - desktop
  - renderer
  - performance
dependencies: []
references:
  - apps/desktop/src/app/desktop-app-state.ts
  - apps/desktop/src/app/App.tsx
  - apps/desktop/electron/application/window-owner.ts
  - TASK-204
  - TASK-246
parent_task_id: TASK-281
priority: high
type: enhancement
ordinal: 284000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the lag probe (TASK-246) shows this is the largest source of the lag the user feels, and TASK-147 did not change it. Main sends the full DesktopAppState to the renderer (`pi-gui:state-changed`) on every change. The renderer then handles it and re-renders the whole App.

Measured in real sessions (recordings in ~/Downloads/lag-results/, before = first 3.7 h of before-task-147-v2, after = after-task-147-v2):
- State pushes: 2,940/h before, 5,114/h after.
- Renderer `ipc:pi-gui:state-changed` own time per push: 11.8 ms before, 13.8 ms after.
- `render:app` per render: 6.8 ms before, 17.9 ms after (6,188 renders/h). `render:sidebar` re-renders on every push too.
- Renderer stalls: 39.7/h before, 73.2/h after. p50 0.8-0.9 s, max 5.0 s.
- 126 of 143 slow key presses in the composer happened during a renderer stall, and only 9 during a main stall. Typing waits a median 560 ms.
- The machine was busy (load about 35 on 10 cores) in both sessions, so absolute times are inflated, but per-push cost is comparable.

TASK-204 makes actions async and adds pending states, but does not reduce the cost of each state push. This task does.

Direction (to decide in an OpenSpec change):
- Coalesce pushes in main: at most one per animation frame, or about 50 ms, while streaming.
- Send changed parts instead of the full snapshot, or let the renderer subscribe to slices (useSyncExternalStore with selectors).
- Memoize App, sidebar and timeline subtrees so a streaming delta in one thread does not re-render the sidebar and the whole App.
- Find what the untagged renderer time is: about 39 s/h after, likely React commit and GC following each push.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 During streaming in one thread, a push that changes only that thread does not re-render the sidebar rows of other threads, checked by a render-count test
- [ ] #2 Main sends at most one state push per animation frame (or a set interval) while streaming, checked by a core test that counts pushes for a burst of events
- [ ] #3 In the scripted lag workload, renderer state-changed own time per hour drops by at least half against the current jk baseline report
- [ ] #4 Typing in the composer while two threads stream records no slow keydown caused by a state push in the lag workload
<!-- AC:END -->
