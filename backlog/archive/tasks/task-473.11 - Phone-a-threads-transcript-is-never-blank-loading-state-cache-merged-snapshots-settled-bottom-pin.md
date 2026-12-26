---
id: TASK-473.11
title: >-
  Phone: a thread's transcript is never blank (loading state, cache, merged
  snapshots, settled bottom pin)
status: To Do
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-26T03:44:25Z'
labels:
  - ios
  - remote
  - transcript
dependencies:
  - TASK-473.5
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 648000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's symptom "the transcript shows up empty until I scroll on the phone". Mirror::open_thread clears entries before Subscribe is sent (crates/pi-remote-core/src/mirror.rs); has_older is false, so no loader row shows; the desktop awaits getThreadTranscript/ensureTranscriptLoaded before answering (phone-view.ts). Every snapshot (resync, reconnect) clears entries and keeps only the newest page. Likely cause of the scroll part: in ThreadScreen.swift a LazyVStack under defaultScrollAnchor(.bottom) and ScrollPosition pins on estimated row heights when content jumps from 0 to about 50 rows; when real heights land, the offset can sit past real content and nothing lays out until a drag. TASK-360.47 (bottom pin vs drag) moves under this epic. olderRow's onAppear may chain-load pages if the first layout lands at the top.
Scope: a loading flag on the thread view until the snapshot arrives, with a visible loading state; a per-thread cache of the last entries shown at once on reopen; snapshots merged into held entries instead of replacing them; re-pin after heights settle based on intent, and gate loadOlder until the first pin. First reproduce with the demo latency seam.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After opening a thread and before its snapshot, the view shows a loading state, not an empty list
- [ ] #2 With a delayed snapshot, the last message is visible without any scroll
- [ ] #3 A resync of the open thread keeps the older entries the user had loaded
<!-- AC:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-26T03:44:25Z

---

Duplicate of TASK-473.8: merged into it in the 2026-12-26 reshape of TASK-473 (desktop and phone share one client core).

---
<!-- COMMENTS:END -->
