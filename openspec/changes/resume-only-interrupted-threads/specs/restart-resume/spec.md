## ADDED Requirements

### Requirement: After launch only threads cut off mid-step continue

After pi-gui stopped (a quit, a kill or a crash) and launches again, a thread that was running a step, waited on no card and is in no paused tree SHALL continue from its saved session with the saved, shown note "Resumed after pi-gui stopped: the current step was cut off before it finished.". A thread waiting on a card SHALL show it again and start no run. Every other thread SHALL start nothing. Each launch SHALL give the same result.

#### Scenario: Killed with an idle, a waiting and a working thread, then launched twice

- **WHEN** thread "Idle" has one finished exchange; thread "Waiting" runs the project tool `pick_db`, which asks the choice "Which database?" with the options "Postgres" and "SQLite", and the user ticks "SQLite" without sending; thread "Working" runs the project tool `slow_step`, which waits until the test's gate file is removed; and the app's process group is killed with SIGKILL and the app is launched again with the same data, with no user input
- **THEN** the scripted model receives exactly one request for "Working" after the launch, and its last message is a message that holds "Resumed after pi-gui stopped: the current step was cut off before it finished." exactly once
- **AND** 5 seconds after that request, the scripted model has received no request for "Idle" or "Waiting" since the kill
- **AND** with "Waiting" selected, the card "Which database?" shows the options "Postgres" and "SQLite" with none ticked, its sidebar row has `data-sidebar-indicator="waiting"`, its transcript has exactly one question record for "Which database?" and it shows "Waiting for your answer", and the transcript has no `thread-message-row` element
- **AND** after the model answers the continued request of "Working" with a final reply, a quit request shows no quit prompt and the app exits with code 0; after the app is launched again with the same data, "Waiting" shows exactly one card "Which database?" and exactly one question record for it, and 5 seconds later the scripted model has still received no request for "Idle" or "Waiting" since the kill
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/restart-resume.spec.ts -g "after a kill only the thread cut off mid-step continues and a waiting card comes back once per launch"`
