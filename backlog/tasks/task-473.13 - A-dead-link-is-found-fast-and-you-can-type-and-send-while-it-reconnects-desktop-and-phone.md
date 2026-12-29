---
id: TASK-473.13
title: >-
  A dead link is found fast, and you can type and send while it reconnects
  (desktop and phone)
status: Done
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-28T20:31:14Z'
labels:
  - ios
  - remote
dependencies:
  - TASK-473.17
parent_task_id: TASK-473
priority: high
type: bug
ordinal: 650000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: on_foreground and on_network_changed (crates/pi-remote-core/src/connection.rs) reconnect only when waiting; a socket the core thinks is live is left alone and is found dead only after 3 unanswered pings 5 s apart. sendBinary completion errors are ignored (Sockets.swift). The banner shows Online and a send spins for up to about 15 s. While stale, the composer is disabled (ComposerBar.swift) for the whole handshake. TASK-382 (resolver per connection never ends) moves under this epic.
Scope: on foreground or network change, ping at once with a short timeout (about 2 s) and show "checking" until a pong; report send errors as a closed socket; allow typing while stale and queue the send as "sends when connected", flushed after the snapshot.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Foreground while connected sends a ping, and no pong within the timeout drops the socket
- [ ] #2 While reconnecting the user can type and send; the message is sent once the connection is back
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-26 reshape: Covers the desktop and the phone with the same code in the shared client core (TASK-473.17), as the user decided on 2026-12-26. No subtask merges with only one surface done. Absorbs TASK-382's resolver fix only if it is not merged first.

2026-12-28: OpenSpec change `send-while-reconnecting`. Workflow lead decisions: messages sent while reconnecting wait in the shared core's outgoing messages by id, show in the transcript as "Sends when connected" with Cancel, and are saved on the phone until delivered, cancelled or failed. Drafts and messages with attachments stay in memory only. The desktop window's behaviour does not change: it has no connection that can die. TASK-382 is already merged.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in PR 291 (merge commit 113e987c0). The phone finds a dead connection in 2 s after a return to the app or a network change, ends a connection attempt that does not open after 10 s, and lets the user type and send while it reconnects. Waiting messages go out in order once each, show "Sends when connected" with Cancel, and survive a restart in their own Keychain entry tied to the pairing. OpenSpec change send-while-reconnecting, archived. Deferred: TASK-473.34.
<!-- SECTION:FINAL_SUMMARY:END -->
