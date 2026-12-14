---
id: TASK-360.12
title: Push notifications when a thread needs the user or finishes
status: To Do
assignee: []
created_date: '2026-12-13T00:07:44Z'
updated_date: '2026-12-14T16:48:13Z'
labels:
  - remote
  - ios
  - relay
  - desktop
dependencies:
  - TASK-360.10
parent_task_id: TASK-360
priority: medium
type: feature
ordinal: 432000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The phone app is closed most of the time. Without a push, agents wait for hours on a card the user never sees. The relay sends APNs directly with fetch and an ES256 JWT (proven in the foundation subtask). Notifications carry no thread content, and the relay stays stateless: the desktop sends the device tokens with each push request.

Needs: the TestFlight build (real app id with the push entitlement), the relay and the desktop remote API.

Part of TASK-360 (read its "Confirmed decisions" before starting).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After the user allows notifications, the phone registers its APNs token with the desktop over the encrypted channel, and revoking the phone removes its token
- [ ] #2 When a card opens in a thread, or a thread finishes or fails, every paired phone with notifications on gets one push within 10 seconds, also while the app is closed
- [ ] #3 The notification shows only generic text, without thread title or content, and tapping it opens the app on that thread
- [ ] #4 Push requests are rate limited per room, and the relay keeps no device tokens after sending
- [ ] #5 The APNs key is a Worker secret and never in the repository, and sandbox or production is selectable by configuration
- [ ] #6 Tests cover the relay against a mocked APNs endpoint, the desktop sending the right push requests, and tap handling with a simulated push in the simulator
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decided by the user on 2026-12-14: agents deploy the relay through the Cloudflare MCP tools, uploading the bundle built by wrangler with no login. They never ask the user for `wrangler login`. `pnpm relay:deploy` (wrangler) is the documented one-command deploy for self-hosters only, and its check is a dry run.
<!-- SECTION:NOTES:END -->
