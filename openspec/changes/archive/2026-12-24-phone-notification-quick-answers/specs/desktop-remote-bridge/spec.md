## ADDED Requirements

### Requirement: The bridge seals a push's quick answer, or leaves it out when the sealed value would be too long

The input `push` SHALL take an optional `quick`: the owner thread, the request id and the options. The bridge SHALL seal `quick` into the notice with the title and body. When the sealed value would then be longer than 3000 characters, it SHALL seal the notice without `quick`. The `push` text to the relay SHALL keep exactly the keys `type`, `token`, `thread` and `sealed`, with no readable part of `quick`.

#### Scenario: A push's quick answer is sealed, and a too long one is left out

- **WHEN** a phone with key B pairs, sends `push_registration` with token T, the user confirms it, and main sends `push` for thread `w1:f` with the title "Fix login", the body "PR #21 is ready. Merge it?" and `quick` with thread `w1:l`, card `r1` and the options "Merge and archive", "Merge, keep open" and "Not yet"
- **THEN** the bridge sends the relay exactly one `push` text, whose keys are exactly `type`, `token`, `thread` and `sealed`, with `thread` `w1:f`
- **AND** the text contains none of "Fix login", "Merge it?", "Merge and archive", "Not yet", `r1` and `w1:l`
- **AND** `sealed` opens with key B for the thread `w1:f` to a notice with that title, that body and that `quick`
- **WHEN** main sends the same `push`, but with three options of 300 characters each
- **THEN** the bridge sends one `push` text whose `sealed` has at most 3000 characters and opens with key B for the thread `w1:f` to a notice with the title "Fix login", the body "PR #21 is ready. Merge it?" and no `quick`
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge a_pushs_quick_answer_is_sealed_and_a_too_long_one_is_left_out`
