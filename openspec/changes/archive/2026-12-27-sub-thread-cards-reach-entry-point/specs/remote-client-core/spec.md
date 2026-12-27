## ADDED Requirements

### Requirement: The card and the question records show the raising thread's label

The core SHALL show a card's `from` as the card view's `from`, and a question entry's `from` as the question item's `from`. Both SHALL be none when the desktop sends no `from`. An answer to the card SHALL still go to the card's `thread`.

#### Scenario: A sub-thread card and its record show the raising thread's label

- **WHEN** the open thread `t` gets a snapshot with card `q1` (thread `r`, from "Reviewer", heading "Allow a forced git command?", options "Allow once" and "Refuse", close dismiss) and the entries 10 (user) and 11 (waiting question `q1`, from "Reviewer"), and then the user ticks "Allow once" and sends
- **THEN** the view shows card `q1` with `from` "Reviewer" and no subtask, and the question item 11 has `from` "Reviewer"
- **AND** the core sent one answer for card `q1` to thread `r` with the option "Allow once"
- **WHEN** a change brings a card `q2` and an entry 12 (waiting question `q2`), both with no `from`
- **THEN** card `q2` and question item 12 have no `from`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core cards a_sub_thread_card_and_its_record_show_the_raising_threads_label`
