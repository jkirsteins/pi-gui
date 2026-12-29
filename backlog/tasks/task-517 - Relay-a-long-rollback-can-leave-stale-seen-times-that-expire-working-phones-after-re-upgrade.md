---
id: TASK-517
title: >-
  Relay: a long rollback can leave stale seen times that expire working phones
  after re-upgrade
status: To Do
assignee: []
created_date: '2026-12-27T13:01:47Z'
labels: []
dependencies: []
references:
  - https://github.com/jkirsteins/pi-gui/pull/268
priority: low
type: bug
ordinal: 723000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Found in review of PR #268 (change desktop-forgets-unpaired-phone, task "Desktop forgets an unpaired phone").

The relay (apps/relay/src/worker.ts) keeps a phone's last-seen time in a separate `seen` table and expires the phone row after 30 days with no activity. The relay code from before that change does not update `seen`. If the hosted relay is rolled back to that older code for a long time, a phone that keeps connecting does not refresh its `seen` row. After the new code is deployed again, the same phone id still has the old timestamp, so the new relay may expire the phone before it reconnects, and the phone must pair again.

The approved backfill rule covers only a missing timestamp or one under a different phone id, not this case.

Trigger to act: any rollback of the hosted relay to code without the `seen` table that lasts weeks. A possible fix is to reset or refresh seen times on re-upgrade, for example by storing the relay code version that last wrote `seen`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 After a rollback to relay code without the seen table and a re-upgrade, a phone that connected during the rollback is not expired before 30 days pass from its last connection
<!-- AC:END -->
