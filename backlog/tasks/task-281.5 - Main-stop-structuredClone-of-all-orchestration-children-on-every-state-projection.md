---
id: TASK-281.5
title: >-
  Main: stop structuredClone of all orchestration children on every state
  projection
status: Done
assignee: []
created_date: '2026-12-10T10:26:17Z'
updated_date: '2026-12-13T23:57:00Z'
labels:
  - desktop
  - performance
dependencies: []
references:
  - apps/desktop/electron/application/app-store.ts
  - TASK-279
parent_task_id: TASK-281
priority: medium
type: enhancement
ordinal: 313000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found while designing TASK-279 (2026-12-10). orchestrationState() in apps/desktop/electron/application/app-store.ts structuredClones all orchestration children on every projection, for example on each refreshState. This is outside the ui-state.write tag, so the lag probe does not show it under persistence.

Measured again 2026-12-14 on the user's real data: 507 children, about 30 MB (mostly evidence). One structuredClone of the children list takes about 130 ms of main-thread time; a workspaces copy about 6 ms. One refreshState copies the children at least twice.

Wider scope (user decision, 2026-12-14): the same full children deep copy happens in every whole-state copy, structuredClone(this.state): snapshot() (window activation, view resolution, default state push, theme reads in main.ts), getState(), applyView() and about 20 action methods that return structuredClone(this.state). The window never receives the children (stateForPush strips them), and emit() and projectStateForView() already dropped their deep copies because state is written immutably. This task covers all of these: orchestrationState(), snapshot(), getState(), applyView() and the action returns stop deep-copying the children. Out of scope: the workspaces copies in orchestrationState() and workspaceState(), and the copies of other state fields; they stay as they are.

Direction: share unchanged child objects (immutable updates) instead of deep-cloning. The orchestration owner only reads children or builds new objects with spreads, so sharing is safe there. Note the stale-queued bug (TASK-281.6) made it worse, because stuck supervision loops trigger frequent reconciles.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A state projection with no orchestration child change does not deep-copy the children, checked by an automated test
- [ ] #2 With 270 children of real size, a projection costs under 2 ms of main-thread time for the children part, checked by an automated test
- [ ] #3 snapshot(), getState(), applyView() and the action methods that return a whole-state copy share the children instead of deep-copying them, checked by an automated test on snapshot() or another whole-state copy
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-14: picked up as a Spec task, OpenSpec change share-orchestration-children-in-state-copies. Scope widened by the user to every whole-state copy (see description).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #130: https://github.com/jkirsteins/pi-gui/pull/130
<!-- SECTION:FINAL_SUMMARY:END -->
