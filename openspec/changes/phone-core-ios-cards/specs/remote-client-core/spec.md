## ADDED Requirements

### Requirement: The core mirrors the open card and the question records, and loads section text page by page

The thread view SHALL show the open thread's first card as the desktop last pushed it. The thread's items SHALL include each question record where it was asked, with its heading, subtask label, outcome and sections. The core SHALL load the first section of every waiting record by itself and any other section on request, in pages from byte offset 0, with one request per section, and SHALL ignore pages it did not ask for. A section SHALL show its markdown blocks once its whole text is held.

#### Scenario: Cards and records follow the desktop, and a section over 64 KB loads in pages

- **WHEN** the open thread `w` gets a snapshot with card `K` (thread `L`, subtask "TASK-9 Lead", heading "Which database?", options "Postgres" and "SQLite", close dismiss) and the entries 10 (user), 11 (waiting question `q1`, subtask "TASK-9 Lead", sections "Proposal" and "Design") and 12 (question `q0`, outcome "Red", one unnamed section)
- **THEN** the view shows card `K` with "TASK-9 Lead", "Which database?", both options, no tick and the close label "Dismiss"
- **AND** the items are a message 10 and the questions 11 (no outcome, "Proposal" loading, "Design" not loading) and 12 (outcome "Red")
- **AND** the core sent exactly one `section_request`: thread `w`, question `q1`, section 0, offset 0
- **WHEN** the desktop sends the first page of a 70000-byte "Proposal" text that starts "# Proposal" and holds a character of more than one byte
- **THEN** the core asks for section 0 at the byte length of that page
- **AND** the same page again, a page for another thread, a page for `q0`, and a page at another offset send nothing and change nothing
- **WHEN** the desktop sends the rest of the text
- **THEN** "Proposal" is not loading and its blocks start with the heading "Proposal", and no request is sent
- **WHEN** the user asks for the "Design" section twice
- **THEN** exactly one `section_request` (section 1, offset 0) is sent and "Design" shows loading
- **WHEN** a change without `cards` arrives
- **THEN** card `K` still shows
- **WHEN** the core resyncs and gets a new snapshot with the same card and entries
- **THEN** "Proposal" keeps its blocks and is not asked for again, and "Design" is not loading and is asked for again from offset 0 when the user asks
- **WHEN** a change has `cards` empty and entry 11 with outcome "SQLite"
- **THEN** no card shows, question 11 shows the outcome "SQLite", and "Proposal" keeps its blocks
- **WHEN** the user opens another thread and opens `w` again, and the snapshot holds `q1` waiting again
- **THEN** the core asks for `q1` section 0 at offset 0 and for nothing else
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core cards card_and_question_records_follow_the_desktop_and_sections_load_page_by_page`

### Requirement: The user answers or dismisses the open card

With a card shown, Send SHALL send an `answer` to the card's own thread with the ticked option and the text that is not blank, and Dismiss SHALL send a `dismiss`. Steer and Queue SHALL be off. A tick SHALL select one option or clear it. While the card's command waits, or the view is stale, card events SHALL send nothing. A refused answer SHALL show the desktop's error, which stays after the card closes.

#### Scenario: The card answers with an option, text or both, dismisses, and shows a lost race

- **WHEN** the open thread `w` runs and shows card `K` of thread `L` with the options "Postgres" and "SQLite"
- **THEN** the composer allows Send and Stop and does not allow Steer or Queue, and Steer and Queue send nothing
- **WHEN** the user ticks option 1, ticks it again, then ticks 0 and then 1
- **THEN** the card shows option 1 ticked, after the second tick no tick, and at the end option 1 ticked
- **WHEN** the user sends "keep it small"
- **THEN** the core sends a command for thread `L` with `answer` (card `K`, option 1, text "keep it small"), and the card shows pending
- **AND** a tick, a Send and a Dismiss while it is pending send nothing
- **WHEN** the result is ok and a change brings card `K2`
- **THEN** `K2` is not pending and has no tick
- **WHEN** the user sends "   " and then "Use the cache"
- **THEN** the first sends nothing, and the second sends `answer` (card `K2`, no option, text "Use the cache")
- **WHEN** card `K3` comes, the user ticks option 0 and sends an empty text
- **THEN** the core sends `answer` (card `K3`, option 0, no text)
- **WHEN** card `K4` comes and the user dismisses it
- **THEN** the core sends `dismiss` (card `K4`) for thread `L`
- **WHEN** the desktop refuses it with "Answered on the desktop: SQLite" and then a change has `cards` empty
- **THEN** the composer error is "Answered on the desktop: SQLite", no card shows, and the core sent nothing more
- **WHEN** card `K5` comes, the user sends "now", and the desktop goes offline before the result
- **THEN** the composer error is "Not confirmed: the connection was lost.", and a tick, a Send and a Dismiss send nothing while the view is stale
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core cards the_card_answers_with_an_option_text_or_both_and_dismisses`

## MODIFIED Requirements

### Requirement: A demo host in the core simulates a desktop

The core SHALL have a demo mode that runs a simulated desktop inside the core, with projects, a running thread that streams a reply, and a thread with the needs-you mark and an open approval card. The approval card SHALL have a question record with two sections, served page by page. The demo SHALL answer the card like a desktop: an option, text, or both, or Cancel. The demo SHALL feed its pushes through the same mirror as a real desktop and SHALL use only the timer and render effects.

#### Scenario: The demo shows projects, streaming replies and a thread that needs the user

- **WHEN** an unpaired core starts the demo, the user opens the running thread, and fake time advances in steps of the demo timer
- **THEN** the state is demo, the view is not stale, and it shows at least 2 projects and a thread with the needs-you mark
- **AND** the open running thread's last assistant entry streams, grows with each tick and then finishes with the thread idle
- **AND** older entries of the open thread load by paging; sending to an idle thread adds the user entry and a streamed reply, with the thread running and then idle; and stop ends a running reply at once with the thread idle
- **AND** during the whole run the core requests no socket, storage or random effect
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core demo demo_host_simulates_a_desktop_inside_the_core`

#### Scenario: The demo approval card is read and answered

- **WHEN** the demo starts and the user opens "Approve the dark mode design"
- **THEN** the view shows the card with the heading "Approve the dark mode design", the subtask "TASK-15 Dark mode", the option "Confirm" and the close label "Cancel"
- **AND** item 6 is a waiting question with the sections "Proposal" and "Design", and "Proposal" shows blocks whose text starts "Switch the app to a dark theme when the system is dark."
- **WHEN** the user asks for "Design"
- **THEN** "Design" shows blocks, and its last block's text ends "End of the design."
- **WHEN** the user ticks "Confirm" and sends "Ship it"
- **THEN** no card shows, question 6 has the outcome "Confirm", "Ship it" is a user entry followed by a streamed reply, and the thread has no needs-you mark
- **WHEN** in a new demo the user sends "Approved" with no tick
- **THEN** question 6 has the outcome "Not answered" and no card shows
- **WHEN** in a new demo the user dismisses the card
- **THEN** question 6 has the outcome "Cancel", no card shows, and the thread has no needs-you mark
- **AND** in all three runs the core requests no socket, storage or random effect
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core demo demo_approval_card_is_read_and_answered`
