## MODIFIED Requirements

### Requirement: The desktop admits the phone that takes over the room

Only the authenticated desktop SHALL admit, with `{"type":"admit","phone":"<id>","ms":<n>}`. While the admit lasts, a phone with that id SHALL replace the connected phone, which is closed with code 4403 and reason `another phone connected`. An admit SHALL replace the earlier one and last `ms` milliseconds, at most 300000. The relay SHALL keep it only in the desktop socket's attachment. `ready` SHALL carry `"version":2`.

#### Scenario: A phone the desktop admits takes over the room, and no other phone can

- **WHEN** an authenticated desktop and phone A are in a room, A sends the text `{"type":"admit","phone":"<id of C>","ms":60000}`, phone C connects, the desktop sends `{"type":"admit","phone":"<id of B>","ms":60000}`, phone B connects, and then A connects again and C connects again
- **THEN** the desktop's `ready` is `{"type":"ready","phone":false,"known":null,"version":2}`, and its first `phone-joined` is `{"type":"phone-joined"}`
- **AND** C's first connection is closed with code 4403 and reason `another phone connected` within 1 second, and A's socket stays open
- **AND** when B connects, A's socket is closed with code 4403 and reason `another phone connected`, B gets `desktop online`, the desktop gets `{"type":"phone-joined"}` and no `phone-left`, and the desktop's next frame reaches B and no other socket
- **AND** A's new connection and C's second connection are each closed with code 4403 and reason `another phone connected` within 1 second, and B's socket stays open
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "a phone the desktop admits takes over the room and no other phone can"`

#### Scenario: An admit lasts at most 300000 ms, and ends when its time passes or when the desktop admits with ms 0

- **WHEN** an authenticated desktop and phone A are in a room, the desktop admits phone C with `ms` 1000, 200 milliseconds pass, and C connects
- **AND** the desktop then admits phone D with `ms` 1000, 1500 milliseconds pass, and D connects
- **AND** the desktop then admits phone B with `ms` 60000, then admits B with `ms` 0, and B connects
- **THEN** C takes over the room: A is closed with code 4403 and reason `another phone connected`, C gets `desktop online`, and the desktop gets `phone-joined`
- **AND** D and B are each closed with code 4403 and reason `another phone connected` within 1 second
- **AND** C's socket stays open, and the desktop gets no message after C's `phone-joined`
- **AND** `admitExpiry` from `apps/relay/src/limits.ts`, the function the relay uses to compute an admit's end, gives 301000 for a start of 1000 and `ms` 10000000, 300999 for `ms` 299999, and 0 for `ms` 0 and for `ms` -5
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "an admit ends when its time passes or when the desktop admits with ms 0"`

### Requirement: The relay stores only the key of the room's last attested phone

The relay SHALL store only one `phone` row per room, with the phone id, key and counter of the last accepted attestation, and one `seen` row with that phone id and when it was last seen. An attestation SHALL replace them, an assertion SHALL update them, and a `drop`, an `unpair` or an expiry SHALL delete both. It SHALL NOT store frames, admits, nonces or any other data. A room with no authenticated desktop or no proven phone SHALL have no alarm.

#### Scenario: Only the last attested phone's key is stored, and a drop deletes it

- **WHEN** a relay in development mode is given a test authority's root, phone A attests while admitted, A and the desktop exchange binary frames that hold a random 32-byte marker, the desktop admits phone B, B attests and takes over the room, B's socket closes, and the runtime stops
- **THEN** no file in the persist folder holds the marker, as raw bytes or as hex, base64 or base64url text
- **AND** the room's SQLite file has no table other than `__miniflare_do_name`, `_cf_METADATA`, `phone` and `seen`, `phone` has exactly the columns `id`, `phone`, `key`, `public_key` and `counter`, and it has one row: B's id with B's key id, a 65-byte public key and counter 0
- **AND** `seen` has exactly the columns `id`, `phone` and `at`, and one row: B's id and an `at` within the last 60 seconds
- **WHEN** the runtime starts again on the same folder, A connects with a valid assertion with counter 1, the desktop drops A, B connects with a valid assertion with counter 1, the desktop drops B, everyone leaves and the runtime stops
- **THEN** A's connection is closed with code 4447 and reason `not paired`, B's connection got `desktop online` before its drop, and the drop of A left B's row in place
- **AND** the `phone` and `seen` tables have no row, and `metadata.sqlite` holds only `_cf_ALARM` with no row
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "the relay stores only the last attested phone's key and drop deletes it"`

## ADDED Requirements

### Requirement: The proven phone can unpair itself, and the desktop learns which phone the relay knows

`ready` SHALL carry `"known"`: the phone id of the room's `phone` row, or `null` when there is none. The proven phone SHALL be able to send the text `{"type":"unpair"}`. The relay SHALL then delete the row, drop the phone's rate bucket, send the desktop `{"type":"known","known":null}`, and close the phone with 4410 `dropped`, so the desktop also gets `phone-left`. A desktop `drop` sends no `known` message.

#### Scenario: A phone's unpair deletes its row, and the desktop learns it at once and on its next connect

- **WHEN** a relay in development mode has an authenticated desktop, phone A attests while admitted and closes, and a new desktop socket with the same key authenticates
- **THEN** that desktop's `ready` is `{"type":"ready","phone":false,"known":"<id of A>","version":2}`
- **WHEN** A connects again with an assertion, gets `desktop online`, and sends the text `{"type":"unpair"}`
- **THEN** within 1 second the desktop gets `{"type":"known","known":null}` and then `{"type":"phone-left"}`, and A is closed with code 4410 and reason `dropped`
- **AND** a new connection of A with an assertion is closed with code 4447 and reason `not paired`, and the desktop gets no message for it
- **AND** a new desktop socket's `ready` has `"known":null`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "a phone's unpair deletes its row and the desktop learns it at once and on its next connect"`

### Requirement: The relay forgets a phone it has not seen for 30 days

An accepted proof and the proven phone's leaving SHALL set the `seen` time to now. A `seen` row that is missing or names another phone SHALL count as seen now. When a socket connects and when the desktop sends a text, the relay SHALL delete a `phone` row whose `seen` time is more than `PHONE_IDLE_MS` (30 days) ago and whose phone has no proven socket, and send the desktop `{"type":"known","known":null}`. A development relay SHALL take the idle time from its variable `PHONE_IDLE_MS` when set.

#### Scenario: A phone not seen for the idle time is forgotten, and a connected phone is not

- **WHEN** a relay in development mode runs with the variable `PHONE_IDLE_MS` set to 3000, an authenticated desktop admits phone A, A attests and stays connected, 4000 milliseconds pass, and a new desktop socket with the same key authenticates
- **THEN** its `ready` has `"known":"<id of A>"`
- **WHEN** A closes, 2000 milliseconds pass, and a new desktop socket authenticates
- **THEN** its `ready` has `"known":"<id of A>"`
- **WHEN** 4000 more milliseconds pass with no phone, and A connects with an assertion while the desktop stays connected
- **THEN** the desktop gets `{"type":"known","known":null}`, A is closed with code 4447 and reason `not paired`, and a new desktop socket's `ready` has `"known":null`
- **AND** `PHONE_IDLE_MS` in `apps/relay/src/limits.ts` is 2592000000
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "a phone not seen for the idle time is forgotten and a connected phone is not"`

#### Scenario: The relay before this change and the new relay share a room's storage both ways, and an assertion refreshes the seen time

- **WHEN** the relay code of commit `2ff369654` (a frozen copy in `apps/relay/test/fixtures/relay-before-unpair`) runs in development mode with a test authority's root, phone A attests while admitted with a valid attestation by the test authority (no development proof), and the runtime stops
- **AND** the current relay starts on the same folder with the same root and `PHONE_IDLE_MS` set to 3000, and a desktop authenticates at time T0
- **THEN** the desktop's `ready` has `"known":"<id of A>"`
- **WHEN** 1500 milliseconds pass, A connects at time T1 with a valid assertion by its key with counter 1, gets `desktop online` at time T2, stays connected, 2000 more milliseconds pass, and the runtime stops while A is still connected (a stop runs no close handler, so A's leaving does not refresh the seen time)
- **THEN** `seen` has one row: A's id and an `at` from T1 to T2, so later than T0 + 1000 and earlier than the stop - 1000
- **WHEN** the relay code of commit `2ff369654` starts again on the same folder (a rollback), a desktop admits phone B, B attests with the test authority, B closes, B connects again with a valid assertion with counter 1, and the runtime stops
- **THEN** B's attestation and assertion each get `desktop online`
- **WHEN** the current relay starts again on the same folder with `PHONE_IDLE_MS` set to 3000, and a desktop authenticates
- **THEN** its `ready` has `"known":"<id of B>"`, B connects with a valid assertion with counter 2 and gets `desktop online`, and after the runtime stops `seen` has one row with B's id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "the relay before this change and the new relay share a room's storage both ways"`

### Requirement: The hosted relay runs the code that reports the known phone

The hosted relay `wss://pi-relay.kirsteins.me` SHALL run this change's code in production mode before the pull request merges. The smoke script `apps/relay/scripts/smoke.mjs` SHALL require `ready` to be exactly `{"type":"ready","phone":false,"known":null,"version":2}` for a new room.

#### Scenario: The hosted relay's ready for a new room carries known null

- **WHEN** `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me` runs
- **THEN** it prints `desktop ready`, `unproven phone refused`, `bypass refused`, `test attestation refused`, `unpaired phone refused` and `desktop got no phone`, then `RELAY_SMOKE_OK`, and exits 0
- **Verified by:** `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me`
