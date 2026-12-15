## MODIFIED Requirements

### Requirement: A scheduled run stopped before its turn starts records nothing

When the start of a scheduled run waits at the turn gate and is withdrawn before the turn begins, for example because the user archived the run's thread, the system SHALL record no run and no error for it. A recurring task SHALL keep the next run time it got when it fired. A one-time task SHALL be completed. A task whose target or creating thread is archived SHALL still be deleted.

#### Scenario: A paused scheduled run whose thread is archived

- **WHEN** the load pause is on, the load is high, thread C's reply is held open so one turn runs and the load floor of 1 starts nothing, a recurring task and a one-time task, both creating a new thread per run, come due, both run threads show "Paused - high load", and the user archives both run threads
- **THEN** neither task has a run or an error, the recurring task is active with the next run time it got when it fired, and the one-time task is completed
- **AND** neither run thread received the task's instruction
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "archiving a paused scheduled run records no run"`
