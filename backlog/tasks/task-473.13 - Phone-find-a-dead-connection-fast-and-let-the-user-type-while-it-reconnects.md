---
id: TASK-473.13
title: 'Phone: find a dead connection fast, and let the user type while it reconnects'
status: To Do
assignee: []
created_date: '2026-12-24T10:07:49Z'
updated_date: '2026-12-24T10:09:05Z'
labels:
  - ios
  - remote
dependencies:
  - TASK-473.5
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
