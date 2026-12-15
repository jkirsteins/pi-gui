---
id: TASK-360.7
title: 'Rust client core (Crux): pairing, connection states and the thread mirror'
status: Done
assignee: []
created_date: '2026-12-13T00:07:32Z'
updated_date: '2026-12-14T22:40:11Z'
labels:
  - remote
  - rust
  - ios
dependencies:
  - TASK-360.2
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 427000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
All phone logic lives in a Crux core so it can be tested without a device and reused by future native pi-gui clients (macOS, Android, a desktop without Electron). The SwiftUI shell only draws state and performs effects. Offline and reconnect behaviour is an MVP requirement: the user must always see whether the desktop is reachable, and the app must recover by itself.

Needs: the protocol crate. Provides: the core that the iOS shell draws, including a demo host that App Review, screenshots and UI tests use.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The core models pairing from a scanned payload, stored credentials, and the connection states connecting, online, desktop offline, reconnecting, incompatible version and revoked
- [ ] #2 After a lost socket the core retries with exponential backoff and jitter, retries at once when the shell reports foreground or a network change, and resyncs from a full snapshot when the desktop returns, without pairing again
- [ ] #3 The core mirrors the desktop projection (snapshot, changes, gap recovery) and exposes view models for the thread list, an open thread's transcript with paging, and the composer with send, steer or queue, and stop
- [ ] #4 While the desktop is unreachable the last view stays visible, marked stale, with commands disabled
- [ ] #5 A demo host in the core simulates a desktop with projects, running threads, streaming replies and open cards
- [ ] #6 Every effect (socket, secure storage, time, randomness) goes through Crux effects or middleware, and cargo tests drive every state above with deterministic time and randomness
- [ ] #7 The core has no dependency on iOS APIs
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: remote-client-core
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #137: https://github.com/jkirsteins/pi-gui/pull/137
<!-- SECTION:FINAL_SUMMARY:END -->
