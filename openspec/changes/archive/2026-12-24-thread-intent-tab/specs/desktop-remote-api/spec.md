## ADDED Requirements

### Requirement: The phone gets the open thread's intent and its changes

The phone SHALL get the open thread's intent, the same one the desktop Intent tab shows, and every change to it, also when the thread's title does not change. It SHALL get no intent when no thread is open. A long intent SHALL be cut and end with " [trimmed]", so every message still fits the phone connection's size limit.

#### Scenario: The phone gets the worker's intent and the confirmed understanding live

- **WHEN** a lifecycle task's lead L has the first message "Show the goal." and no confirmed understanding, and its designer worker is W; the phone opens W; then the task's understanding "## Goal\n\nShow it." is confirmed and L is renamed to "[Design] Intent demo"; then the phone closes the thread
- **THEN** with W open, the phone gets the intent "Show the goal." as not confirmed yet
- **AND** after the confirmation it gets one change with the understanding "## Goal\n\nShow it."
- **AND** with no thread open it gets no intent
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "the phone gets the worker's intent and the confirmed understanding live"`

#### Scenario: The phone follows a task state change with no title change

- **WHEN** the phone has a lifecycle task's lead L open, not confirmed yet; then the task's understanding "## Goal" is set while nothing in the thread list changes
- **THEN** the phone gets one change with the understanding "## Goal" and no thread list rows
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "the phone follows a task state write that changes no title"`

#### Scenario: A long intent is cut and every message still fits

- **WHEN** the phone opens a thread, among 400 listed threads, whose understanding is 20000 bytes of "é"; and, separately, a thread whose understanding is 16384 ESC control characters, which then grows by 16384 "x" characters in front
- **THEN** every message the phone gets is at most 65519 bytes
- **AND** each intent it gets ends with " [trimmed]", keeps whole characters, and is at most 16 KiB plus the suffix as sent
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a long intent is cut and every message still fits|an intent of control characters is cut by its JSON size"`
