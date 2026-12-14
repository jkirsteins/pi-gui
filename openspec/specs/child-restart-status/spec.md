# child-restart-status Specification

## Purpose

TBD - created by archiving change fix-child-status-after-restart. Update Purpose after archive.

## Requirements

### Requirement: A child keeps its started state across a restart

The system SHALL treat a child as started when its loaded transcript has a worker reply, or when its saved evidence has a record with source `worker-reported` or `command`. An idle started child SHALL have status `complete`, also when its transcript is not loaded. An idle child with neither SHALL have status `queued`. `list_threads` and the busy check of `archive_child_threads` SHALL use this status.

#### Scenario: Finished child lists as complete after a restart

- **WHEN** the app starts with a saved child whose status is `queued`, whose evidence has a `worker-reported` record, whose session is idle, and whose transcript is not loaded, and its parent calls `list_threads`
- **THEN** the child is listed with status `complete`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/orchestration-restart-status.spec.ts -g "a child that finished before a restart lists as complete"`

#### Scenario: Child with only command evidence lists as complete after a restart

- **WHEN** the app starts with a saved child whose status is `queued`, whose only evidence besides the "Child thread created" record is a `command` record, whose session is idle, and whose transcript is not loaded, and its parent calls `list_threads`
- **THEN** the child is listed with status `complete`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/orchestration-restart-status.spec.ts -g "a child whose only start evidence is a command lists as complete after a restart"`

#### Scenario: Never-started child stays queued after a restart

- **WHEN** the app starts with a saved child whose evidence has only the "Child thread created" record, whose session is idle, and whose transcript is not loaded, and its parent calls `list_threads`
- **THEN** the child is listed with status `queued`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/orchestration-restart-status.spec.ts -g "a child that never started stays queued after a restart"`

#### Scenario: Finished child can be archived after a restart

- **WHEN** the app starts with a saved finished child as in the first scenario, its transcript stays empty after the session opens, and its parent calls `archive_child_threads` for it
- **THEN** the child is archived and is not skipped as "has not started its work"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/orchestration-restart-status.spec.ts -g "a child that finished before a restart can be archived"`

### Requirement: Finished and archived children stop their supervision loops

When the system projects a child whose session is archived, it SHALL stop the child's supervision loop: status `stopped`, gate `stop`, no next run, reason "Child thread archived.". A loop that is already stopped SHALL stay unchanged. An idle started child that is not archived SHALL get the `wake` gate with no next run. This settling SHALL send no message to the parent.

#### Scenario: Startup settles loops saved as monitoring

- **WHEN** the app starts with three saved children whose loops are `monitoring` and overdue: a finished child that is not archived, a finished child that is archived, and a never-started child that is archived; and the supervision tick runs once
- **THEN** no child has a next supervision run, the finished open child has the `wake` gate, both archived children have `stopped` loops, and no message is delivered to the parent
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/orchestration-restart-status.spec.ts -g "no supervision loop ticks for finished or archived children after a restart"`
