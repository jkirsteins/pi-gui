---
id: TASK-275
title: 'Renderer: stop re-handling and re-rendering the full app state on every push'
status: Done
assignee: []
created_date: '2026-12-09T17:21:04Z'
updated_date: '2026-12-10T15:03:55Z'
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
ordinal: 120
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
- [x] #1 During streaming in one thread, a push that changes only that thread does not re-render the sidebar rows of other threads, checked by a render-count test
- [x] #2 Main sends at most one state push per animation frame (or a set interval) while streaming, checked by a core test that counts pushes for a burst of events
- [x] #3 In the scripted lag workload, renderer state-changed own time per hour drops by at least half against the current jk baseline report
- [x] #4 Typing in the composer while two threads stream records no slow keydown caused by a state push in the lag workload
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: delta-state-pushes (archived as openspec/changes/archive/2026-12-10-delta-state-pushes; new specs render-scope and state-pushes). PR #78, merged as 42a583b7.

Criteria #3 and #4 are gated by deterministic count tests, as the user decided: each push while streaming is under 10% of the full state, and while two threads stream and the user types, the timeline and idle rows render 0 times and pushes for both threads arrive during typing. The timing evidence is the smoke lag workload with --force on a busy machine (load 21-38): renderer ipc:pi-gui:state-changed own time was about 88 s/h on jk (77532f58) and about 4.8 s/h on the branch, with no slow key presses on the branch. Both reports are in the PR #78 description.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Main batches state pushes per window (at most one per 50 ms, leading and trailing edge) and sends sequence-numbered changes instead of the full state. A window gets a full push when it is new, after its renderer crashes, and when it asks for one after a missed push (pi-gui:state-resend). The renderer merges each change so unchanged objects keep their identity, and the sidebar, thread rows and timeline are memoized. A push for one thread now re-renders only that thread's row and its parents' rows. Smoke lag workload: renderer state-push time fell from about 88 s/h to about 4.8 s/h. Review: 10 blocking findings in 2 fix rounds, 9 fixed and 1 refuted. Follow-up TASK-281.7: the lag probe's state.push section does not cover batched trailing flushes.
<!-- SECTION:FINAL_SUMMARY:END -->
