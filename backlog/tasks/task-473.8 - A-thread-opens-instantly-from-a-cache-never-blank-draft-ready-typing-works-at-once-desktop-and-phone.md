---
id: TASK-473.8
title: >-
  A thread opens instantly from a cache: never blank, draft ready, typing works
  at once (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-27T23:37:26Z'
labels:
  - desktop
  - ux
dependencies:
  - TASK-473.17
parent_task_id: TASK-473
priority: high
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
- [ ] #1 With the host delayed by 2 s, opening a recently viewed thread shows its transcript and draft at once and accepts typing, on desktop and phone
- [ ] #2 Opening a thread never shows an empty transcript without a loading state, and the last message is visible without any scroll
- [ ] #3 A resync of the open thread keeps the older entries already loaded
- [ ] #4 Text typed straight after opening a thread is kept
- [ ] #5 After opening a thread, a reconnect, a resync or a return from the background, the transcript area shows messages with the last one visible, without any scroll, on desktop and phone
- [ ] #6 A test first reproduces the transcript staying empty until a scroll on the code before the fix, and passes after it
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-26 reshape: absorbs TASK-473.11 (phone transcript never blank, merged snapshots, settled bottom pin), TASK-281.27 (instant drafts on thread switch) and TASK-457 (draft dropped right after a thread opens). Covers the desktop and the phone with the same code in the shared client core (TASK-473.17), as the user decided on 2026-12-26. No subtask merges with only one surface done. Their audit notes still apply.

2026-12-26: the user stressed this symptom: the transcript is frequently invisible until they start scrolling (seen on the phone). This is the top priority of this subtask. Likely cause (unproven): ThreadScreen.swift LazyVStack under defaultScrollAnchor(.bottom) plus ScrollPosition pins on estimated row heights when content jumps from 0 to many rows, leaving the offset past real content; every snapshot also clears entries. Reproduce first.

2026-12-27: started as Spec task, OpenSpec change instant-thread-open-from-cache. Decisions: cache is memory only, last ~10 threads; a cold open shows a loading state and takes typing at once. If the phone blank-until-scroll bug cannot be reproduced after a serious attempt (delayed/held snapshots, tall rows, iPhone and iPad sizes, resync while shown), criterion 6 is marked could-not-reproduce with evidence, and every likely cause is still removed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #275: https://github.com/jkirsteins/pi-gui/pull/275
<!-- SECTION:FINAL_SUMMARY:END -->
