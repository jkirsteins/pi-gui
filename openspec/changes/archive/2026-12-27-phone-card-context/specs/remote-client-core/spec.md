## ADDED Requirements

### Requirement: The card names the entry of its context and Show context scrolls to it

The card view SHALL have `context`: the index of the open thread's loaded `question` entry whose id is the card's id, that has no outcome and at least one section. It SHALL be none when there is no such entry. The event `ShowCardContext` SHALL, when the card has a context, stop following the bottom, drop a pending settle, and raise `scroll.to_context` by one. With no context it SHALL change nothing.

#### Scenario: The card points at its record, and Show context leaves the bottom

- **WHEN** the open thread `T` has 50 loaded entries and the view is at the bottom, and a change brings card `c1` and entry 50, a waiting question `c1` with one unnamed section
- **THEN** the card view has `context` 50
- **WHEN** the user sends `ShowCardContext`
- **THEN** `scroll.to_context` is one higher
- **AND** a geometry sample with grown content (top 1200, bottom 2000, content 2400) does not raise `scroll.to_bottom`
- **WHEN** a snapshot holds card `c1` and entry 50 as a waiting question `c1` with no section
- **THEN** the card view has no `context`, and `ShowCardContext` leaves `scroll.to_context` as it was
- **WHEN** a snapshot holds card `c1` and no question entry `c1`
- **THEN** the card view has no `context`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core cards the_card_points_at_its_record_and_show_context_leaves_the_bottom`
