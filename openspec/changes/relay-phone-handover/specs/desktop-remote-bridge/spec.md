## ADDED Requirements

### Requirement: The bridge admits the pairing phone and drops a revoked phone

While a pairing secret is valid and unused, the bridge SHALL keep the relay admitting the phone id derived from it, with `ms` set to the time left, also after a reconnect. When a phone pairs with it, the bridge SHALL end the admit with `ms` 0 and save the id as the record's `relay_id`. On revoke of a record with a `relay_id`, the bridge SHALL send `drop` with it before it closes the connection. A record with no `relay_id` SHALL get no `drop`.

#### Scenario: The admit follows the pairing code across a reconnect, and Revoke drops the saved relay id

- **WHEN** a bridge whose connection got `ready` with `"version":2` gets `create_pairing`, with the default lifetime of 300000 milliseconds
- **THEN** in the same step it sends a text that parses as `{"type":"admit","phone":"<id of the secret>","ms":300000}`
- **WHEN** 100 seconds pass on the test clock, the connection is lost, and the new connection gets `ready` with `"version":2`
- **THEN** on that `ready` it sends a text that parses as `admit` for the same id with `ms` 200000
- **WHEN** phone B pairs with that secret
- **THEN** it sends a text that parses as `admit` for the same id with `ms` 0, and the saved awaiting record of B has `relay_id` equal to that id
- **WHEN** main sends `revoke` for B
- **THEN** the outputs of that step hold a text that parses as `{"type":"drop","phone":"<id of the secret>"}`, before the `Close` of the connection
- **WHEN** the connection that the revoke opened gets `ready` with `"version":2`, still 100 seconds after `create_pairing`, so before the secret's 300 seconds pass
- **THEN** it sends no `admit`, because the secret was used
- **WHEN** a new bridge starts from saved phones whose paired phone P has no `relay_id`, gets `ready` with `"version":2`, and main sends `revoke` for P
- **THEN** it sends no `drop`, and its saved phones have P revoked
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-node bridge the_admit_follows_the_pairing_code_and_revoke_drops_the_saved_relay_id`
