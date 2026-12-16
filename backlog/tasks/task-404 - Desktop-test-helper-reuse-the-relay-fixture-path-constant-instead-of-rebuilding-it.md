---
id: TASK-404
title: >-
  Desktop test helper: reuse the relay fixture path constant instead of
  rebuilding it
status: To Do
assignee: []
created_date: '2026-12-16T02:34:46Z'
labels:
  - remote
  - relay
  - desktop
  - tests
dependencies: []
priority: low
type: chore
ordinal: 495000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review NOTE from TASK-360.17 (PR #156): apps/desktop/tests/helpers/remote-bridge.ts:34 builds its own path to the frozen old-relay fixture (apps/relay/test/fixtures/relay-without-handover/) instead of re-exporting RELAY_WITHOUT_HANDOVER_DIR from apps/relay/test/wrangler-dev.mjs, as design Decision 6 of the relay-phone-handover change describes. Both paths resolve today, but moving the fixture would mean changing two constants.

Fix: import or re-export the one constant from the relay test helper.

Related tasks: TASK-360.17
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The desktop remote-bridge test helper takes the old-relay fixture path from the relay test helper's RELAY_WITHOUT_HANDOVER_DIR, and the old-relay Electron scenario still passes
<!-- AC:END -->
