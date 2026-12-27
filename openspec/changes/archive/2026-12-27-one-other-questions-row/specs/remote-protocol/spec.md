## MODIFIED Requirements

### Requirement: The envelope carries the Sub-thread cards type and the raising thread's label at version 15

`SUPPORTED_VERSIONS` SHALL be 1 to 15, and `SUBTHREAD_CARDS_SINCE_VERSION` SHALL be 15. `DecisionType` SHALL keep the variant `subthread_card`, which needs version 15: a desktop no longer sends it in a decision row, and a phone still reads it in a decision entry saved under it and in the rows of an older desktop. The protocol version SHALL NOT change for this. `Card` and `QuestionEntry` SHALL have an optional `from`: the label of the worker or helper thread that raised the card. A peer that does not know `from` ignores it.

#### Scenario: The Sub-thread cards type and the raising thread's label have the documented JSON

- **WHEN** the test serializes the decision type `subthread_card`, a decision row for it labelled "Sub-thread cards" with the value `ask`, as an older desktop sends it, a `Card` with id "q1", thread "w:r", from "Reviewer", heading "Allow a forced git command?", the options "Allow once" and "Refuse" and close `dismiss`, a `QuestionEntry` with id "q1", from "Reviewer" and the outcome "Allow once", and the same card and entry without `from`
- **THEN** they are `"subthread_card"`, `{"decision_type":"subthread_card","label":"Sub-thread cards","value":"ask"}`, `{"id":"q1","thread":"w:r","from":"Reviewer","heading":"Allow a forced git command?","options":["Allow once","Refuse"],"close":"dismiss"}` and `{"id":"q1","from":"Reviewer","outcome":"Allow once"}`, and the two without `from` have no `from` key
- **AND** every string above parses back equal to the value it came from
- **AND** `SUPPORTED_VERSIONS` is 1 to 15 and `SUBTHREAD_CARDS_SINCE_VERSION` is 15
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol subthread_cards subthread_cards_and_the_raising_thread_label_have_the_documented_json`
