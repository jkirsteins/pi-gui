## MODIFIED Requirements

### Requirement: Entering done stands the task down

When a lead's task enters done, the system SHALL, without any agent tool call, stop every running thread the lead started (directly or further down), complete the active scheduled tasks created by or targeting the lead or those threads, and then archive those threads, which deletes their scheduled tasks (thread-archive). The lead SHALL keep running, stay open and stay selected.

#### Scenario: Babysitter mid-run at merge

- **WHEN** a lead has started an idle implementer and a PR Babysitter that is mid-run with an active 10-minute wake-up, the lead has a scheduled task of its own with a new-thread target, the babysitter runs `git push` after the pull request is merged, and the lead then moves the task to done
- **THEN** the babysitter's push is refused, the babysitter is stopped and idle, the implementer and the babysitter are both archived, the babysitter's wake-up no longer exists, the lead's own scheduled task is completed with no next run time, the lead is not archived and is still the selected thread, and the lead's `set_stage` call reports the stage as done
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/task-done-stand-down.spec.ts -g "entering done stops and archives the task's workers and deletes their schedules" --repeat-each=5 --workers=3`

#### Scenario: Other threads are left alone

- **WHEN** a lead's task enters done while a thread the lead did not start is running and has an active scheduled task
- **THEN** that thread keeps running, is not archived, and its scheduled task stays active
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/task-done-stand-down.spec.ts -g "entering done leaves threads, schedules and archive state outside the task alone" --repeat-each=5 --workers=3`

#### Scenario: Only the lead signals done

- **WHEN** a lead's `set_stage` moves its task to done, and when a worker thread or a stage change to any other stage happens
- **THEN** the plugin sends the task-done signal with the lead's session id exactly once for the lead's move to done, and never otherwise
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/task-done.test.ts "only a lead entering done signals the app to stand the task down"`
