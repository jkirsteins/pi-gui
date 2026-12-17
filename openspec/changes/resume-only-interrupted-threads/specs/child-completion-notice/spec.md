## MODIFIED Requirements

### Requirement: One request produces at most one notice, also across restarts

The app SHALL remember across restarts which parent requests still owe a notice. A notice already delivered SHALL NOT be delivered again after a restart. A run still going when the app quit SHALL be reported once its continued run ends, or, when it waited on a card, once the run the card's answer starts ends. Any other run that still owes a notice at the next start SHALL be reported then.

#### Scenario: A notice is not sent again after a restart

- **WHEN** a parent has received the notice for a child's run, and the app is quit and started again with the same data
- **THEN** 5 seconds after the restart the parent's transcript still holds exactly one notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "a notice is not sent again after a restart"`

#### Scenario: A run cut off by quitting is reported after restart

- **WHEN** child C's run, started by `create_child_thread`, is waiting on a model server that does not answer C's first request; child D's run, started by `create_child_thread` from the same parent, runs the project tool `pick_db`, whose card "Which database?" with the options "Postgres" and "SQLite" is open; and the app is quit with "Quit now" and started again with the same data
- **THEN** after the restart the server receives a new request for C that holds "Resumed after pi-gui stopped: the current step was cut off before it finished." exactly once, D shows the card "Which database?", and 3 seconds after C's new request the server has received no request for D and the parent's transcript holds no notice
- **AND** after the server answers C's request with the reply "Back 7X", the parent's transcript holds exactly one notice, for C, and it contains `Status: completed` and "Back 7X"
- **AND** after the user ticks "Postgres" on D's card and clicks the send button, and the server answers D's next requests until D replies "D done 4Q", the parent's transcript holds exactly one notice for D, and it contains `Status: completed` and "D done 4Q"; the parent's transcript then holds exactly two notices
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "worker runs cut off by quitting are reported once, when they end after restart"`
