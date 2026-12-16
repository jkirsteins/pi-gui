---
id: TASK-360.18
title: Closing the pairing QR panel cancels its one-time secret and the relay admit
status: In Progress
assignee: []
created_date: '2026-12-15T18:04:09Z'
updated_date: '2026-12-16T06:16:27Z'
labels:
  - remote
  - desktop
  - security
dependencies:
  - TASK-360.17
parent_task_id: TASK-360
priority: low
type: enhancement
ordinal: 489000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found by the TASK-360.17 designer on 2026-12-15. In the Settings pairing from TASK-360.6, closing the pairing QR panel by hand does not cancel its one-time pairing secret. The secret stays valid until a phone uses it or it expires (5 minutes). Someone who photographed the QR code could still pair during that time. The desktop's Allow prompt still protects against this, because a new phone gets access only after the user confirms it.

TASK-360.17 ties the relay's admit for the new phone to the secret: it ends when the secret is used or expires (workflow decision, 2026-12-15). So once this task cancels the secret on close, the admit should end too, with an admit of 0 ms to the relay. The user agreed to file this as its own task. It is not yet part of the running epic workflow.

Needs: TASK-360.17 (admit and drop on the relay). It would fit before hardening (TASK-360.13) and the App Store release (TASK-360.14).

Related tasks: TASK-360.6, TASK-360.13, TASK-360.17
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Closing the pairing QR panel by hand cancels its one-time secret at once, and a phone that then tries that QR code is refused
- [ ] #2 Closing the panel also ends the relay admit for that secret's phone id
- [ ] #3 Closing the panel has no effect on a phone that is already paired or connected
- [ ] #4 Electron end-to-end tests cover every criterion above
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
OpenSpec change: pairing-secret-follows-panel. Scope decided by the workflow (2026-12-16): a pairing secret is valid only while its QR code is on screen in this app run. Close, a new code replacing it, leaving Settings and closing the window each cancel the secret and end its relay admit (ms 0); the bridge drops leftover pending secrets at start.
<!-- SECTION:NOTES:END -->
