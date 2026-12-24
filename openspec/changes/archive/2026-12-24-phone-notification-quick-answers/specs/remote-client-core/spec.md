## ADDED Requirements

### Requirement: An answer chosen on a notification goes to the desktop over a fresh session

On `NotificationAnswer { id, thread, card, option }`, the core SHALL send a `command` for `thread` with the action `answer`, the card and the option, and no text. It SHALL send it only on a session whose socket it connected after the answer arrived, so it SHALL reconnect when an older socket is open; a socket from before may have died while the app was suspended. On the desktop's `command_result`, the core SHALL ask the shell for `NotificationOutcome { id, error }`.

#### Scenario: A notification answer goes over a fresh session on a cold launch and while online

- **WHEN** a core with stored credentials gets `NotificationAnswer` with id `n1`, thread `w1:l`, card `r1` and option 1 before `Start`, then starts, loads its credentials, connects and opens a session with the fake desktop
- **THEN** the desktop reads exactly one `command` on that session, for thread `w1:l`, whose action is `answer` with card `r1`, option 1 and no text
- **WHEN** the desktop sends `command_result` with that command's id and `ok` true
- **THEN** the shell gets exactly one `NotificationOutcome`, with id `n1` and no error
- **WHEN** another core that is paired and online with an open session gets `NotificationAnswer` with id `n2`, thread `w1:a`, card `r2` and option 0
- **THEN** the shell gets `Close` for the open connection and `Connect` for a new one, and the desktop reads no `command` on the old session
- **AND** after the new session opens, the desktop reads one `command` for thread `w1:a` whose action is `answer` with card `r2`, option 0 and no text
- **WHEN** the core then gets `NotificationAnswer` with id `n3`, thread `w1:a`, card `r3` and option 2, and the desktop sends `command_result` with `ok` true for both commands
- **THEN** the desktop reads the `n3` answer on the same session, the shell gets no further `Connect`, and the shell gets `NotificationOutcome` for `n2` and for `n3`, each with no error
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core notification_answers a_notification_answer_goes_over_a_fresh_session_on_a_cold_launch_and_while_online`

### Requirement: A notification answer that does not land reports why

When an answer does not land, the core SHALL ask the shell for `NotificationOutcome` with an error, once per answer: the desktop's refusal; "The desktop is offline."; "The connection closed before the desktop confirmed the answer." when the session ends before the result; "The desktop did not answer in time." 20 seconds after the event; or "This phone is not paired.".

#### Scenario: A notification answer that does not land reports why

- **WHEN** a core gets `NotificationAnswer` with id `n1`, the answer reaches the desktop over a fresh session, and the desktop sends `command_result` with `ok` false and the error "Answered on the desktop: Not yet"
- **THEN** the shell gets exactly one `NotificationOutcome` for `n1`, with the error "Answered on the desktop: Not yet"
- **WHEN** a paired online core gets `NotificationAnswer` with id `n2`, connects again, and the relay sends that the desktop is offline
- **THEN** the shell gets exactly one `NotificationOutcome` for `n2`, with the error "The desktop is offline.", and the desktop reads no `command`
- **WHEN** a paired online core gets `NotificationAnswer` with id `n3`, connects again, and the new socket opens but the relay sends nothing more
- **THEN** after 19999 ms the shell has no `NotificationOutcome`, and after 20000 ms it has exactly one, for `n3`, with the error "The desktop did not answer in time."
- **WHEN** a core sends the answer of `NotificationAnswer` with id `n4` over a fresh session, and the socket then closes with code 1006 before any `command_result`
- **THEN** the shell gets exactly one `NotificationOutcome` for `n4`, with the error "The connection closed before the desktop confirmed the answer."
- **WHEN** a core with no stored credentials gets `NotificationAnswer` with id `n5` before `Start`, then starts and loads nothing
- **THEN** the shell gets exactly one `NotificationOutcome` for `n5`, with the error "This phone is not paired.", and asks for no socket operation
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core notification_answers a_notification_answer_that_does_not_land_reports_why`
