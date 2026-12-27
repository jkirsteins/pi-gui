## ADDED Requirements

### Requirement: The envelope carries message ids from version 16

`SUPPORTED_VERSIONS` SHALL be 1 to 16, and `MESSAGE_ID_SINCE_VERSION` SHALL be 16. From this version the command id of `send`, `steer` and `queue` SHALL be the message id, and a desktop SHALL answer a repeated id like the first one without a second send. `TranscriptEntry` SHALL have an optional `message_id`. The README SHALL describe this.

#### Scenario: Message ids have the documented JSON and older JSON is unchanged

- **WHEN** the test serializes a user `TranscriptEntry` with index 0, the text "hi" and the `message_id` "m-0123456789abcdef0123456789abcdef", and the same entry without a `message_id`
- **THEN** the first is `{"index":0,"kind":"user","text":"hi","streaming":false,"message_id":"m-0123456789abcdef0123456789abcdef"}`, and the second has no `message_id` key
- **AND** both parse back to equal values
- **AND** `SUPPORTED_VERSIONS` is 1 to 16 and `MESSAGE_ID_SINCE_VERSION` is 16
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol message_ids message_ids_have_the_documented_json`

## MODIFIED Requirements

### Requirement: The envelope carries the Sub-thread cards type and the raising thread's label at version 15

`SUBTHREAD_CARDS_SINCE_VERSION` SHALL be 15. `DecisionType` SHALL keep the variant `subthread_card`, which needs version 15: a desktop no longer sends it in a decision row, and a phone still reads it in a decision entry saved under it and in the rows of an older desktop. The protocol version SHALL NOT change for this. `Card` and `QuestionEntry` SHALL have an optional `from`: the label of the worker or helper thread that raised the card. A peer that does not know `from` ignores it.

#### Scenario: The Sub-thread cards type and the raising thread's label have the documented JSON

- **WHEN** the test serializes the decision type `subthread_card`, a decision row for it labelled "Sub-thread cards" with the value `ask`, as an older desktop sends it, a `Card` with id "q1", thread "w:r", from "Reviewer", heading "Allow a forced git command?", the options "Allow once" and "Refuse" and close `dismiss`, a `QuestionEntry` with id "q1", from "Reviewer" and the outcome "Allow once", and the same card and entry without `from`
- **THEN** they are `"subthread_card"`, `{"decision_type":"subthread_card","label":"Sub-thread cards","value":"ask"}`, `{"id":"q1","thread":"w:r","from":"Reviewer","heading":"Allow a forced git command?","options":["Allow once","Refuse"],"close":"dismiss"}` and `{"id":"q1","from":"Reviewer","outcome":"Allow once"}`, and the two without `from` have no `from` key
- **AND** every string above parses back equal to the value it came from
- **AND** `SUPPORTED_VERSIONS` includes 15 and `SUBTHREAD_CARDS_SINCE_VERSION` is 15
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-protocol subthread_cards subthread_cards_and_the_raising_thread_label_have_the_documented_json`
