## ADDED Requirements

### Requirement: Entering done stands the task down

When a lead's task enters the done stage, the system SHALL, without any agent tool call, stop every running thread the lead started (directly or further down) and complete every active scheduled task whose creating thread or existing-thread target is the lead or one of those threads. The lead's own run SHALL NOT be stopped.

#### Scenario: Babysitter mid-run at merge

- **WHEN** a lead's PR Babysitter is mid-run and has an active 10-minute wake-up, the babysitter runs `git push` after the pull request is merged, and the lead then moves the task to done
- **THEN** the babysitter's push is refused, the babysitter is stopped and idle, its wake-up is completed, and the lead's `set_stage` call reports the stage as done
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/task-done-stand-down.spec.ts -g "entering done stops the running babysitter and completes the task's schedules"`

#### Scenario: Other threads are left alone

- **WHEN** a lead's task enters done while a thread the lead did not start is running and has an active scheduled task
- **THEN** that thread keeps running and its scheduled task stays active
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/task-done-stand-down.spec.ts -g "entering done leaves threads and schedules outside the task alone"`

#### Scenario: Only the lead signals done

- **WHEN** a lead's `set_stage` moves its task to done, and when a worker thread or a stage change to any other stage happens
- **THEN** the plugin sends the task-done signal with the lead's session id exactly once for the lead's move to done, and never otherwise
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/task-done.test.ts "only a lead entering done signals the app to stand the task down"`
