---
id: TASK-360.3
title: Relay Worker forwards encrypted frames and reports desktop presence
status: Done
assignee: []
created_date: '2026-12-13T00:07:23Z'
updated_date: '2026-12-14T23:22:57Z'
labels:
  - remote
  - relay
dependencies:
  - TASK-360.1
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 423000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Phone and desktop are rarely on the same network, and neither can accept incoming connections. A tiny relay that both dial out to gives reach from anywhere and a reliable online/offline signal, without a database or user accounts. Because every App Store user shares the hosted relay, it needs abuse limits, and because users may self-host, it must deploy to any Cloudflare account.

Confirmed: Cloudflare Worker plus one SQLite-backed Durable Object per room, WebSocket Hibernation API, opaque frames only, hosted at a subdomain of kirsteins.me. Room ownership must be provable without stored accounts (for example a room id derived from the desktop key). Push sending is added to the relay by the push notification subtask.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A desktop client and a phone client in the same room exchange frames both ways, and clients in other rooms never receive them
- [ ] #2 Only the holder of a room's desktop key can connect as that room's desktop, and a new desktop connection with the same key replaces the old one
- [ ] #3 The paired phone gets a desktop-offline event at once when the desktop socket closes and within 30 seconds when it stops answering heartbeats, and a desktop-online event when it comes back
- [ ] #4 A phone that connects while the desktop is away is told at once that the desktop is offline
- [ ] #5 A room holds at most one desktop and one phone: a second phone connection is refused with a distinct close reason, while a reconnect of the same phone replaces its old socket. Oversized frames and clients over the message-rate limit are refused with distinct close reasons, and the limits are documented
- [ ] #6 The relay stores no frame contents and keeps no state beyond what live sockets need
- [ ] #7 Tests running in the Workers runtime cover every criterion above
- [ ] #8 One command deploys the relay to the configured custom domain, and docs explain how to self-host it on another Cloudflare account
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: relay-worker

Decided by the user on 2026-12-14: a desktop pairs with exactly one phone. A room holds at most one desktop and one phone, and pairing a new phone replaces and revokes the old one.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Merged in pull request #138: https://github.com/jkirsteins/pi-gui/pull/138
<!-- SECTION:FINAL_SUMMARY:END -->
