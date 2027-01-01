## ADDED Requirements

### Requirement: The late draft guard covers every pending send of the thread

When the user sends while earlier sends of the same thread have no answer yet, the core SHALL guard the composer against the texts of all these sends, not only the newest one.

#### Scenario: A late draft update of the first send does not come back after the second send

- **GIVEN** the user typed "first" in thread A, its save is on the way to the host, and the user sent it
- **WHEN** the host has not answered that send, the user types "second" and sends it, and then the host's update holding "first" arrives with a new nonce and the source "persist"
- **THEN** the composer shows ""
