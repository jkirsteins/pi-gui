## ADDED Requirements

### Requirement: The first answer to a card wins

Main SHALL let only the first answer to an open question card act, from a window (Send, a quick answer, Dismiss, Cancel or the board's Approve) or from the phone. The first answer SHALL claim the card before anything is delivered. A later answer SHALL change nothing. A window answer that loses SHALL act as an answer to a closed card does today. A phone answer that loses SHALL get `ok` false with a message that names the winner. An answer that does not reach the thread SHALL give the claim back.

#### Scenario: The first answer wins and a later one changes nothing

- **WHEN** a fake conversation host that records every driver call holds a running thread with the open choice "Which database?" with the options "Postgres" and "SQLite", the phone answers "Postgres" with the text "phone text" and its queue write is held, and while it is held the window sends "SQLite" with the text "desk text", the window clicks Dismiss, and the phone answers option 1; then the write is released
- **THEN** the window's send fails with "This question was closed before your answer reached it. Your message was not sent.", its Dismiss changes nothing, the second phone answer gets `ok` false with "Answered on the phone: Postgres", and the first gets `ok` true
- **AND** the host recorded exactly one queue write, "phone text", and one response, the value "Postgres"
- **WHEN** after that the window sends the option "SQLite" alone and the phone answers option 1
- **THEN** the window's send records no driver call and the phone gets `ok` false with "Answered on the phone: Postgres"
- **WHEN** on a new card of an idle thread the window sends "SQLite" while the runtime's response is held, and the phone answers option 0 and then dismisses
- **THEN** both phone commands get `ok` false with "Answered on the desktop: SQLite", and the host recorded one response, the value "SQLite"
- **WHEN** on a new card of the running thread the window sends the text "neither" alone while its queue write is held, and the phone answers option 0
- **THEN** the phone gets `ok` false with "Closed on the desktop without an answer."
- **WHEN** on a new card the phone answers option 0 with a text whose queue write the driver refuses with "the driver refused it"
- **THEN** the phone gets `ok` false with "the driver refused it", the card is still open, and a window send of "SQLite" then answers it
- **WHEN** a card is closed by Stop and the phone then answers it
- **THEN** the phone gets `ok` false with "This card is already closed."
- **WHEN** on a new confirmation card of the idle thread the phone answers option 0 while the runtime's response is held, the window clicks Cancel through `closeQuestionCard`, which the window's IPC calls for every response, and the response is then released
- **THEN** the host recorded one response, `confirmed` true, for that card, and the phone gets `ok` true
- **WHEN** on a new confirmation card of the idle thread the window sends `confirmed` true through `closeQuestionCard`, as the workflow board's Approve does, and the phone then answers option 0
- **THEN** the phone gets `ok` false with "Answered on the desktop: Confirm"
- **WHEN** on a new confirmation card of the idle thread the runtime rejects the response with "runtime rejected the response" and the phone answers option 0, and then answers option 0 again
- **THEN** the first answer gets `ok` false with "runtime rejected the response", and the second gets `ok` false with "This card is already closed."
- **WHEN** the window answers an open text prompt with the value "typed" through `closeQuestionCard`
- **THEN** the host records that response
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/card-answer-race.spec.ts -g "the first answer wins and a later one changes nothing"`
