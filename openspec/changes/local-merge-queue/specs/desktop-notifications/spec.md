## ADDED Requirements

### Requirement: An eject from the merge queue notifies

When the merge queue ejects a head to fixing, `ThreadNotifier` SHALL pick it for the task's lead thread like a failed run of that thread: the same target, the same viewed and muted rules. The body SHALL start with "Fixing before merge: " and end with the eject reason. The pick SHALL go to the desktop notification and to the phone push.

#### Scenario: An eject notifies the desktop and the phone once

- **WHEN** a `ThreadNotifier` with a recording desktop sink and a recording phone sink gets, in order, a merge queue eject for lead A (`w1:a`) with the reason "CI failed on a2 after one re-run: lint"; an eject for lead V, which the viewed check reports as viewed; and an eject for the workflow subtask lead L, whose notification target is the workflow thread F (`w1:f`)
- **THEN** the desktop sink gets exactly two notifications, for A and then F, and the body of the first is "Fixing before merge: CI failed on a2 after one re-run: lint"
- **AND** the phone sink gets exactly two pushes, with the thread ids `w1:a` and `w1:f` in this order, and each push's title and body equal those of the desktop notification at the same position
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-notifier.spec.ts -g "an eject notifies the desktop and the phone once"`
