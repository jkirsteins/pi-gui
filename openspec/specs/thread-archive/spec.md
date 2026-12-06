# thread-archive Specification

## Purpose

Makes archiving a thread mean that nothing in it keeps going: no run, no queued message and no scheduled wake-up, so an archived thread cannot act or fail behind the user's back.

## Requirements

### Requirement: Archiving stops the thread's work

When the user archives a thread, directly or because an ancestor was archived, the system SHALL stop a run in progress in that thread, drop its queued messages so none is delivered afterwards, and pause every active scheduled task whose existing-thread target is that thread, in the same action.

#### Scenario: Parent archived while its child is busy

- **WHEN** the user archives a parent thread while its child thread is mid-turn, has a queued follow-up message, and is the target of an active scheduled task
- **THEN** the child is archived and idle, the queued follow-up is never delivered to it, and the scheduled task is paused
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-archive-stops-work.spec.ts -g "archiving a parent stops its running child, drops its queued message and pauses its schedule"`

### Requirement: A schedule paused by an archive records no error

The system SHALL pause a scheduled task for an archive without setting its last error and without recording a failed run, and SHALL never record the error "Scheduled task target thread is missing or archived." for a task paused this way.

#### Scenario: Paused by archive, then due

- **WHEN** a scheduled task is paused because its thread was archived, and its former next run time passes
- **THEN** the task stays paused with no last error, no new run is recorded, and nothing is delivered
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/app-store-scheduled-tasks.spec.ts -g "pausing for archived threads records no error and the task does not fire"`

### Requirement: Unarchiving does not restart scheduled tasks

The system SHALL leave a scheduled task paused when its thread is unarchived; only the user or an agent turns it back on.

#### Scenario: Unarchive

- **WHEN** the user unarchives a thread whose scheduled task was paused by archiving it
- **THEN** the scheduled task is still paused
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-archive-stops-work.spec.ts -g "unarchiving a thread leaves its schedule paused"`
