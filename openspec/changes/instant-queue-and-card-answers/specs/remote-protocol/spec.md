## ADDED Requirements

### Requirement: A card answer has an id from version 20

`SUPPORTED_VERSIONS` SHALL include 20, and `ANSWER_ID_SINCE_VERSION` SHALL be 20. From this version the command id of `answer` SHALL be the id of the answer and of the message its text becomes, and a desktop SHALL answer a repeated id like the first one without a second answer. The JSON of `answer` SHALL NOT change. A queued message SHALL have an optional `steering` field, left out when false, that says that it steers the running turn. The README SHALL describe both.

#### Scenario: The protocol offers version 20 and answers keep their JSON

- **WHEN** a phone and a desktop that both support version 20 agree on a version
- **THEN** they use version 20
- **AND** an `answer` command serializes as in version 19, and a queued message that does not steer has no `steering` field
