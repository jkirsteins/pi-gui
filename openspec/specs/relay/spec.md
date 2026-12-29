# relay Specification

## Purpose

A Cloudflare Worker relay that forwards opaque frames between one desktop and one phone per room, proves room ownership with a signed challenge, and stores nothing.

## Requirements

### Requirement: Frames pass only between a room's desktop and its phone

The relay SHALL forward each binary frame from the room's phone to the room's authenticated desktop, and each binary frame from that desktop to the phone, unchanged and with no header. It SHALL tell the desktop when a phone socket joins and when the phone leaves. It SHALL never forward a frame to another room.

#### Scenario: Desktop and phone exchange frames, and another room gets none

- **WHEN** an authenticated desktop and a phone are in room A, an authenticated desktop and a phone are in room B, the room A phone sends one binary frame, and the room A desktop sends one binary frame
- **THEN** the room A desktop gets `ready` with `"phone": false`, then `phone-joined`, then the phone's frame unchanged
- **AND** the room A phone gets the desktop's frame unchanged
- **AND** no client in room B gets any binary frame
- **AND** when the room A phone closes, the room A desktop gets `phone-left`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "frames pass between the room's desktop and phone only"`

### Requirement: Only the holder of a room's key is that room's desktop

A desktop SHALL become a room's desktop only after it signs the relay's challenge with the Ed25519 key that hashes to the room id. Any other first message SHALL close it with 4401 `auth failed`. A desktop still waiting for auth SHALL get the same close when a newer desktop connects. A desktop that authenticates SHALL replace the room's old desktop, closed with 4409 `replaced`.

#### Scenario: A desktop that cannot sign for the room is refused

- **WHEN** a phone is in a room, and desktop connections to that room send, as their first message, a valid signature by another key, a signature by the room's key over a different nonce, and a binary frame
- **THEN** the relay closes each of them with code 4401 and reason `auth failed`
- **AND** when a desktop connection waits for auth without sending anything and a newer desktop connection to the room opens, the waiting one is closed with code 4401 and reason `auth failed`, and the newer one gets a challenge
- **AND** the phone never gets `desktop online`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "a desktop that cannot sign for the room is closed with auth failed"`

#### Scenario: A new desktop with the same key replaces the old one

- **WHEN** a desktop and a phone are in a room, and a second desktop authenticates with the same key
- **THEN** the second desktop gets `ready` with `"phone": true`, and the first desktop is closed with code 4409 and reason `replaced`
- **AND** the phone gets `desktop online` once more and no `desktop offline`
- **AND** the phone's next frame reaches the second desktop
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "a new desktop with the same key replaces the old one"`

### Requirement: A room holds one phone

A phone SHALL connect with a phone id of 22 base64url characters that it keeps for its pairing. While a proven phone socket is in the room, a connection with the same phone id SHALL replace it once its proof is accepted, closing the old socket with code 4409 and reason `replaced`. Unless the desktop admitted it, a connection with another phone id SHALL be refused with code 4403 and reason `another phone connected`.

#### Scenario: The same phone replaces its socket, and another phone is refused

- **WHEN** an authenticated desktop admitted phones Q and then P, each attested in turn, so P took over the room from Q, the desktop sends no more admits, and then Q connects again, P connects again with the same id and proves itself, P's new socket closes, and Q connects again and sends an assertion by its key
- **THEN** Q's first new connection is closed with code 4403 and reason `another phone connected` within 1 second, P's socket stays open, and the desktop gets no message for it
- **AND** P's old socket is closed with code 4409 and reason `replaced`, P's new socket gets `desktop online`, the desktop gets `phone-joined` once more and no `phone-left`, and the desktop's next frame reaches only P's new socket
- **AND** after P's new socket closes, the desktop gets `phone-left`, and Q's last connection is closed with code 4447 and reason `not paired`, because P's attestation replaced Q's key, and the desktop gets no message for it
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "the same phone replaces its socket and another phone is refused"`

### Requirement: The phone learns the desktop's presence

The phone SHALL get `desktop online` or `desktop offline` as its first message after its proof is accepted, `desktop online` each time a desktop authenticates, and `desktop offline` when the room's authenticated desktop leaves.

#### Scenario: The desktop closes and comes back

- **WHEN** a desktop and a phone are in a room, the desktop closes its socket, and then a desktop authenticates with the same key
- **THEN** the phone gets `desktop offline` within 1 second of the close, and `desktop online` within 1 second of the new desktop's `ready`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "the phone learns at once when the desktop closes and when it comes back"`

#### Scenario: A phone joins while the desktop is away

- **WHEN** a phone that paired earlier proves itself in a room that has no desktop now, and another phone that paired earlier proves itself in a room whose only desktop now is connected but has not authenticated
- **THEN** each phone gets `desktop offline` as its first message after the challenge, within 1 second of sending its proof
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "a phone that joins while the desktop is away is told it is offline"`

### Requirement: A desktop that stops sending heartbeats is reported offline within 30 seconds

Every client SHALL send the text `ping` as soon as its socket opens and then every 5 seconds. The relay SHALL close a client with code 4408 and reason `heartbeat timeout` when it sent no `ping` for 15 seconds. While an authenticated desktop and a phone are connected, the relay SHALL check every 10 seconds, so the phone learns of a silent desktop within 30 seconds of its last `ping`.

#### Scenario: The desktop stops sending heartbeats

- **WHEN** a desktop and a phone are in a room, both send `ping` every 5 seconds for 20 seconds, and then the desktop stops sending `ping` but keeps its socket open, while the phone goes on
- **THEN** the phone gets no `desktop offline` in the first 20 seconds
- **AND** it gets `desktop offline` at least 14 and at most 30 seconds after the desktop's last `ping`
- **AND** the desktop is closed with code 4408 and reason `heartbeat timeout`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "the phone learns within 30 seconds when the desktop stops sending heartbeats"`

### Requirement: The relay refuses traffic over its limits

The relay SHALL close a client that sends a frame of more than 65535 bytes with code 4413 and reason `frame too large`. It SHALL close a client that sends messages faster than its rate limit (a burst of 100, refilled at 50 per second) with code 4429 and reason `rate limited`. A proven phone's rate limit SHALL belong to its attested device (its key), so a new socket of the same device goes on with the same bucket. A desktop and an unproven phone SHALL each have their own bucket per socket.

#### Scenario: Frames over the size limit are refused

- **WHEN** a desktop and a phone are in a room, the phone sends a 65535-byte frame, the desktop sends a 65535-byte frame, then the phone sends a 65536-byte frame, then the phone connects again with the same phone id, and then the desktop sends a 65536-byte frame
- **THEN** both 65535-byte frames are forwarded unchanged
- **AND** the phone and then the desktop are each closed with code 4413 and reason `frame too large`
- **AND** no part of either 65536-byte frame reaches the other side: the desktop gets only `phone-left` after the phone's frame, and the phone's new socket gets only `desktop offline` after the desktop's frame
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "frames over the size limit are refused with frame too large"`

#### Scenario: A client over the message rate is refused

- **WHEN** a phone in a room with an authenticated desktop sends 200 one-byte frames at once
- **THEN** the phone is closed with code 4429 and reason `rate limited`
- **AND** the desktop got at least 100 and fewer than 200 of those frames
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "a client over the message rate is refused with rate limited"`

#### Scenario: The message rate counts per attested device across reconnects

- **WHEN** an authenticated desktop and proven phone P are in a room, P sends 90 one-byte frames at once, then a new socket of P proves itself with the same key, and as soon as it gets `desktop online` it sends 90 one-byte frames at once
- **THEN** P's old socket is closed with code 4409 and reason `replaced`, and the new socket is closed with code 4429 and reason `rate limited`
- **AND** the desktop got at least 100 and fewer than 180 of the 180 frames
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "the message rate counts per attested device across reconnects"`

### Requirement: One command deploys the relay, and the docs explain it

`pnpm relay:deploy` SHALL run `wrangler deploy` for `apps/relay`, whose config targets `pi-relay.kirsteins.me`, no `workers.dev` URL and no `vars`. The relay's `dev` script SHALL run development mode. `apps/relay/README.md` SHALL document the protocol, every limit and close code, App Attest, self-hosting, simulator pairing and the recorded live run. `apps/ios/README.md` SHALL explain simulator pairing. `docs/remote-architecture.md` SHALL link to the relay README.

#### Scenario: The deploy command and config are right and build without a login

- **WHEN** the root and relay `package.json` files and `apps/relay/wrangler.jsonc` are read, and `wrangler deploy --dry-run` runs with an empty temporary home folder
- **THEN** `relay:deploy` is `pnpm --filter @pi-gui/relay run deploy`, the relay's `deploy` script is `wrangler deploy`, its `dev` script is `wrangler dev --var RELAY_MODE:development`, and the config has the Worker name `pi-relay`, the one route `pi-relay.kirsteins.me` with `custom_domain: true`, `workers_dev: false`, the `ROOM` binding to `Room`, the migration `v1` with `new_sqlite_classes: ["Room"]`, and no `vars`
- **AND** the dry run exits 0, and the smoke client prints `RELAY_SMOKE_OK` and exits 0 against a relay on the local runtime that runs without `RELAY_MODE` and with a test authority's root in `APP_ATTEST_TEST_ROOT`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "one command deploys the relay to pi-relay.kirsteins.me"`

#### Scenario: The readme documents the protocol, the limits, self-hosting and the live run

- **WHEN** `apps/relay/README.md`, `apps/relay/src/limits.ts`, `apps/ios/README.md` and `docs/remote-architecture.md` are read
- **THEN** the relay readme has the sections `## Protocol`, `## Limits`, `## Close codes`, `## App Attest`, `## Develop and test`, `## Self-hosting` and `## Deployed run`
- **AND** the limits section has one row for each exported number in `limits.ts` with the same value, and the close codes section has one row for each close code and reason in `limits.ts`
- **AND** the App Attest section names `RELAY_MODE`, `development`, `APP_ATTEST_TEST_ROOT`, `FN5YR78T7X.me.kirsteins.pi`, `appattestdevelop` and `appattest`
- **AND** the develop section and `apps/ios/README.md` each name `pnpm --filter @pi-gui/relay dev` and `Settings -> Phone access`
- **AND** the self-hosting section names `wrangler login`, `routes`, `pnpm relay:deploy` and `RELAY_MODE`
- **AND** the deployed run section has a date, `wss://pi-relay.kirsteins.me`, the smoke command, and output that holds `RELAY_SMOKE_OK`
- **AND** `docs/remote-architecture.md` links to `../apps/relay/README.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/readme.test.mjs "the readme documents the protocol, the limits, App Attest, self-hosting and the live run"`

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

### Requirement: The desktop can drop its phone at once

The authenticated desktop SHALL be able to send `{"type":"drop","phone":"<phone id>"}`. When the connected phone has that id, the relay SHALL close it with 4410 `dropped`, and the desktop SHALL get `phone-left`. The relay SHALL delete that id's stored key and end the desktop's admit for that id, so the phone cannot prove itself again until a new admit and a new attestation. A drop for another id SHALL do nothing.

#### Scenario: Drop closes only the matching phone

- **WHEN** an authenticated desktop admitted phone A with `ms` 60000 and A attested and is in the room, the desktop sends `drop` for another phone id, 500 milliseconds pass, the desktop sends `drop` for A's id, A connects again and sends an assertion, and then, still within the 60000 ms, A connects again and sends a new attestation
- **THEN** after the first drop, A's socket stays open and the desktop gets no message
- **AND** after the second drop, A is closed with code 4410 and reason `dropped` within 1 second, and the desktop gets `phone-left`
- **AND** A's assertion is closed with code 4447 and reason `not paired`, A's new attestation is closed with code 4446 and reason `not admitted`, and the desktop gets no message for either
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "drop closes only the matching phone and deletes its key"`

### Requirement: A new phone joins a room only with a valid App Attest attestation that the desktop admits

The relay SHALL send each phone socket a `challenge` with a fresh nonce first. It SHALL accept an `attest` proof only while the authenticated desktop admits the phone id, and only when Apple's checks pass over the client data `pi-relay-phone-v1\n<room id>\n<phone id>\n<nonce>` for app `FN5YR78T7X.me.kirsteins.pi`. An accepted one SHALL replace the room's stored key. A bad one SHALL close with 4442 `attestation invalid`, an unadmitted one with 4446 `not admitted`.

#### Scenario: An admitted phone attests and joins, and later joins again with assertions

- **WHEN** a relay in development mode is given a test authority's root, an authenticated desktop admits phone P, and P connects and sends an attestation by the test authority over its challenge
- **THEN** P's first message is a `challenge` with a 43-character nonce, P then gets `desktop online`, and the desktop gets `phone-joined`, and a binary frame from the desktop reaches P
- **WHEN** P closes, and connects again twice, each time sending an assertion by the same key over the new challenge, first with counter 1 and then with counter 5
- **THEN** each new connection gets `desktop online` and the desktop gets `phone-joined` for each
- **AND** after the runtime stops, the room's `phone` table has one row: P's id, the key id, the 65-byte public key and counter 5
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "an admitted phone attests and joins and later joins again with assertions"`

#### Scenario: Bad or unadmitted attestations are refused

- **WHEN** a relay in development mode is given a test authority's root, an authenticated desktop admits phone X, and connections with id X each send one attestation that differs from a valid one in one way: the app id `FN5YR78T7X.me.kirsteins.other`; the app id `AAAAAAAAAA.me.kirsteins.pi`; a leaf signed by a second test authority the relay was not given; client data with another nonce; counter 1; a `key` of another key; the aaguid `appattestfoo`; one flipped byte in the leaf's signature; the CBOR cut in half
- **AND** a connection with phone id Y, which the desktop does not admit, sends a valid attestation
- **THEN** each X connection is closed with code 4442 and reason `attestation invalid`, and Y with code 4446 and reason `not admitted`
- **AND** the desktop gets no message for any of them, and the `phone` table has no row for X or Y
- **AND** a following connection with id X and a valid attestation gets `desktop online`, and the desktop gets `phone-joined`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "bad or unadmitted attestations are refused with attestation invalid or not admitted"`

### Requirement: A paired phone proves each later connection with an assertion

On a later connection the phone SHALL send an `assert` proof over the new challenge. The relay SHALL close a first message that is no proof with 4441 `proof missing`, an assertion with no matching stored key with 4447 `not paired`, one whose counter is not above the stored counter with 4444 `assertion replayed`, and any other bad one with 4443 `assertion invalid`. An accepted assertion SHALL store its counter.

#### Scenario: Missing, invalid, replayed and unpaired proofs are refused with their own reasons

- **WHEN** a relay in development mode is given a test authority's root, phone P attested while admitted and then connected once more with a valid assertion with counter 1, P closed, and new connections with id P then send in turn: the text `{"type":"hello"}`; an assertion by P's key with one flipped signature byte; an assertion by P's key over the client data of another nonce; the exact assertion message of P's accepted counter-1 connection; a fresh assertion by P's key with counter 1; an assertion by another key; and a connection with phone id Q, which has no stored key, sends an assertion
- **THEN** they are closed, in order, with 4441 `proof missing`, 4443 `assertion invalid`, 4443 `assertion invalid`, 4444 `assertion replayed`, 4444 `assertion replayed`, 4447 `not paired` and 4447 `not paired`
- **AND** the desktop gets no message for any of them, and P's stored counter stays 1
- **AND** a following connection with id P and a valid assertion with counter 2 gets `desktop online`, and the desktop gets `phone-joined`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "missing, invalid, replayed and unpaired proofs are refused with their own reasons"`

### Requirement: The relay accepts real attestations and assertions from Apple

`apps/relay/src/attest.ts` SHALL hold Apple's App Attest root and verify attestations and assertions with WebCrypto in the Workers runtime, at a given time. A fixture recorded on the user's iPhone with the development-signed app SHALL verify against that root at its recorded time. The fixture SHALL hold no private key.

#### Scenario: The attestation and assertions recorded on a real iPhone verify against Apple's root

- **WHEN** a Worker that imports `apps/relay/src/attest.ts` runs in the local Workers runtime and checks the fixture `apps/relay/test/fixtures/app-attest.json`
- **THEN** its attestation, with the fixture's room, phone id and attestation nonce, verifies at `recordedAt` with only Apple's root as trusted, with environment `appattestdevelop` and a 65-byte public key whose SHA-256 is the fixture's key id
- **AND** the first assertion verifies with stored counter 0 and gives a counter c1 of at least 1, and the second verifies with stored counter c1 and gives a counter c2 above c1
- **AND** the second assertion gives `replayed` with stored counter c2, and `invalid` with the first assertion's nonce or with one flipped signature byte
- **AND** the attestation is refused with one flipped byte in the leaf's signature, with another nonce, and 1 millisecond after the leaf's `notAfter`
- **AND** the built-in root has SHA-256 `1cb9823ba28ba6ad2d33a006941de2ae4f513ef1d4e831b9f7e0fa7b6242c932`, and the client data of room `room-1`, phone `WH2zbxNIaypRgFiPHCdroA` and a nonce of 43 `C` characters has SHA-256 `33f2f757a70e3f6ecc474fa352f353caa76a44b7ca80881489822c240660a314`
- **AND** the fixture has exactly the fields `recordedAt`, `room`, `phone`, `key`, `attestation` and `assertions`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/attest.test.mjs "the attestation and assertions recorded on a real iPhone verify against Apple's root"`

### Requirement: A room forwards nothing until a phone has proven itself

A phone socket SHALL count as the room's phone only after the relay accepts its proof. Before that it SHALL get no presence, the desktop SHALL get no `phone-joined` for it, `ready` SHALL report no phone, and no frame SHALL pass to or from it.

#### Scenario: A room with only an unproven phone forwards nothing

- **WHEN** a phone socket connects to a room and sends only `ping`, then a desktop authenticates in that room while the phone socket is still open, the desktop sends a binary frame, 500 milliseconds pass, and then the phone socket sends a binary frame
- **THEN** the phone socket gets only the `challenge` and no other message
- **AND** the desktop's `ready` has `"phone":false`, and the desktop gets no `phone-joined` and no binary frame
- **AND** the phone socket is closed with code 4441 and reason `proof missing`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "a room forwards nothing until a phone has proven itself"`

### Requirement: Only a development relay accepts the development proof

A relay SHALL be in development mode only when its `RELAY_MODE` variable is exactly `development`. In development mode it SHALL accept `{"type":"attest","key":"<key>","dev":true}` and `{"type":"assert","key":"<key>","dev":true}` as proofs under the same admit and stored-key rules, with no Apple data. Without development mode it SHALL close any proof with a `dev` field with 4445 `bypass refused` and ignore `APP_ATTEST_TEST_ROOT`.

#### Scenario: A production relay refuses the bypass and the test root, and a development relay accepts the bypass

- **WHEN** a relay runs without `RELAY_MODE` but with a test authority's root in `APP_ATTEST_TEST_ROOT`, an authenticated desktop admits phone X, and connections with id X send a development attest, then an attest with a valid key and `"dev":false`, then one with `"dev":null`, and then a valid attestation by the test authority, and a connection with phone id Y sends a development assert
- **THEN** the development attest, the `"dev":false` and `"dev":null` attests and Y's development assert are each closed with code 4445 and reason `bypass refused`, the test attestation with 4442 `attestation invalid`, and the desktop gets no message
- **WHEN** a relay runs with `RELAY_MODE` `development`, an authenticated desktop admits phone X, X sends a development attest, closes, and connects again with a development assert of the same key
- **THEN** each connection gets `desktop online`, and the desktop gets `phone-joined` for each
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "only a development relay accepts the development proof and a test root"`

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

### Requirement: The README records a production-mode live run of the bundle the hosted relay runs

Agents SHALL redeploy the hosted relay through the Cloudflare MCP tools with the dry-run bundle and no vars, never with `wrangler login`. Checks SHALL never deploy. `## Deployed run` SHALL record the bundle's SHA-256 and the smoke output against `wss://pi-relay.kirsteins.me`. The smoke script SHALL check that the relay refuses an unproven phone, the development proof, a test attestation and an unpaired phone, and SHALL exit non-zero when one fails.

#### Scenario: The recorded run belongs to the current bundle and shows production mode

- **WHEN** `pnpm relay:deploy --dry-run --outdir <temporary folder>` runs with an empty temporary home folder, and `apps/relay/README.md` is read
- **THEN** the last 64-character hex SHA-256 in the `## Deployed run` section equals the SHA-256 of the `worker.js` that the dry run built
- **AND** after that hash, the section has a code block with the command `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me`, optionally followed by flags, and the next code block's lines hold `desktop ready`, `unproven phone refused`, `bypass refused`, `test attestation refused`, `unpaired phone refused` and `desktop got no phone` in this order, hold no `RELAY_SMOKE_FAILED`, and end with `RELAY_SMOKE_OK`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "the deployed run records a live smoke run of the current bundle in production mode"`

### Requirement: The relay sends a desktop's push to APNs with generic text and keeps no token

On a desktop's `push`, the relay SHALL post the generic body, with no title, and the thread id to APNs, signed with an ES256 JWT that it reuses for 30 minutes, and SHALL answer `push-result` with the APNs status. A `sealed` of 1 to 3000 base64url characters SHALL be passed on unchanged with `"mutable-content":1`; any other `sealed` makes the push invalid. An invalid push SHALL reach no APNs. A phone SHALL never push. The relay SHALL neither store nor log a token, a thread id or a sealed value.

#### Scenario: A desktop's push reaches APNs as a signed request with generic text, and nothing is stored or logged

- **WHEN** a relay runs in the local Workers runtime with a throwaway P-256 key in `APNS_KEY`, key id `TESTKEY123` in `APNS_KEY_ID`, `APNS_ENVIRONMENT` `sandbox` and `APNS_ORIGIN` pointing at a local mock APNs server that answers 200 with an `apns-id` for token T and `400 {"reason":"BadDeviceToken"}` for token T2
- **AND** an authenticated desktop with a proven phone in its room sends, in order: a `push` with a random 64-character hex token T and the thread id `w1:s1`; a `push` with T, `w1:s1` and `sealed` S, a random 400-character base64url string; a `push` with a random 64-character hex token T2 and the thread id `w2:s2`; a `push` with the token `xyz`; a `push` with T, `w1:s1` and `sealed` `a+b`; and a `push` with T, `w1:s1` and a `sealed` of 3001 `A` characters; and the phone sends the first `push` text
- **THEN** the mock receives exactly three requests, the first two `POST /3/device/<T>` and the third `POST /3/device/<T2>`, all with `apns-topic` `me.kirsteins.pi`, `apns-push-type` `alert` and `apns-priority` `10`, and with the same bearer JWT, whose header is `{"alg":"ES256","kid":"TESTKEY123"}`, whose claims hold `iss` `FN5YR78T7X` and a numeric `iat`, and whose signature verifies with the throwaway public key
- **AND** the first request body is exactly `{"aps":{"alert":{"body":"A thread needs your attention."},"sound":"default"},"thread":"w1:s1"}`, the second is exactly `{"aps":{"alert":{"body":"A thread needs your attention."},"sound":"default","mutable-content":1},"thread":"w1:s1","sealed":"<S>"}`, and the third is the first with `"thread":"w2:s2"`
- **AND** the desktop gets `{"type":"push-result","status":200}` twice, then `{"type":"push-result","status":400,"reason":"BadDeviceToken"}`, then `{"type":"push-result","status":400,"reason":"invalid"}` three times, and the phone gets no `push-result`
- **AND** after the runtime stops, no file in the persist folder holds T, T2 or S as text, the bytes that T, T2 or S encode (hex for T and T2, base64url for S), or `w1:s1` or `w2:s2` as text, and the runtime's captured stdout and stderr hold none of T, T2, S, `w1:s1` and `w2:s2`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "a desktop push reaches apns as a signed request with generic text and nothing is stored or logged"`

### Requirement: The relay limits pushes per room

The relay SHALL allow each room a burst of 10 pushes (`PUSH_BURST`), refilled at one push per 60000 ms (`PUSH_REFILL_MS`). A `push` over the limit SHALL reach no APNs, SHALL get `{"type":"push-result","status":429,"reason":"rate limited"}`, and SHALL NOT close the socket. The limit SHALL belong to the room, so a new desktop socket of the same room goes on with the same bucket. Another room SHALL have its own bucket.

#### Scenario: The eleventh push of a room is refused and another room still pushes

- **WHEN** a relay runs with APNs settings and a mock APNs server, the desktop of room A sends 11 `push` messages at once, then connects again with a new socket and sends one more, and the desktop of room B sends one
- **THEN** the mock receives exactly 11 requests: 10 for room A and 1 for room B
- **AND** room A's desktop gets 10 results with status 200 and then `{"type":"push-result","status":429,"reason":"rate limited"}` for the 11th, its socket stays open, and its new socket gets `{"type":"push-result","status":429,"reason":"rate limited"}` for its push
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "the eleventh push of a room is refused and another room still pushes"`

### Requirement: APNs settings come from Worker secrets, and the environment is a setting

The relay SHALL read the APNs key, its id and the environment from the Worker secrets `APNS_KEY`, `APNS_KEY_ID` and `APNS_ENVIRONMENT`. `production` SHALL select `https://api.push.apple.com` and `sandbox` SHALL select `https://api.sandbox.push.apple.com`. `APNS_ORIGIN`, set only by tests, SHALL replace the origin. With a setting missing or invalid, `apnsSettings` SHALL return undefined, which turns push off.

#### Scenario: The environment setting picks the APNs host, and a missing setting turns push off

- **WHEN** `apnsSettings` from `apps/relay/src/push.ts` is called with a key, a key id and `APNS_ENVIRONMENT` `production`, then `sandbox`, then `staging`, then with `production` and `APNS_ORIGIN` `http://127.0.0.1:9`, then with no key, then with no key id
- **THEN** it returns the origin `https://api.push.apple.com`, then `https://api.sandbox.push.apple.com`, then undefined, then `http://127.0.0.1:9`, then undefined, then undefined
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "the environment setting picks the apns host and a missing setting turns push off"`

### Requirement: The relay limits hold with 100 rooms in parallel

With 100 rooms busy at the same time in one relay, each room SHALL still forward only its own frames, unchanged and in order, and the frame size and rate limits SHALL still close each client that breaks them, without affecting the other rooms. The relay README SHALL record the result of the last load test run.

#### Scenario: 100 rooms in parallel keep their frames apart and the limits hold

- **WHEN** one development relay runs in the local Workers runtime, and the test pairs 100 rooms in parallel, each with a desktop that has its own relay key and a phone with the development proof, numbered 0 to 99, and every desktop and phone sends `ping` every 5 seconds, as the real clients do
- **THEN** in every room, 40 frames of 1000 bytes from the phone and 40 from the desktop, sent at once and each carrying its room number and sequence number in its first 8 bytes, all arrive at the other side of the same room, unchanged and in order, and no other binary frame arrives there
- **AND** in every room whose number modulo 3 is 0, the phone then sends one 65536-byte frame: the relay closes that phone with code 4413 and reason `frame too large`, and its desktop gets `phone-left` and no binary frame
- **AND** in every room whose number modulo 3 is 1, after a wait of 2 seconds, the phone sends 200 one-byte frames at once: the relay closes that phone with code 4429 and reason `rate limited`, and its desktop gets at least 90 and fewer than 200 of those frames before `phone-left`
- **AND** after those closes, every room whose number modulo 3 is 2 exchanges 40 more frames each way, which all arrive as above, and none of its sockets is closed
- **AND** the test prints one line that starts with `RELAY_LOAD_OK rooms=100 ` and gives the milliseconds of the pairing, forwarding and limit steps
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/load.test.mjs "100 rooms in parallel keep their frames apart and the frame size and rate limits hold"`

#### Scenario: The relay README records the load test result

- **WHEN** the readme test reads `apps/relay/README.md`
- **THEN** it has a level-2 section "Load test" that contains a date in the form `YYYY-MM-DD` and the command `node apps/relay/test/load.test.mjs` in a code block
- **AND** the code block right after that command block has a line that starts with `RELAY_LOAD_OK rooms=100 `
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/readme.test.mjs "the readme records a load test run of 100 rooms"`

### Requirement: The relay forwards a desktop's badge to APNs and sends silent badge and dismiss pushes

A `push` MAY carry `badge`, which the relay SHALL add inside `aps`. A `badge` message (`token`, `badge`, optional `done`) SHALL post `aps` with the badge, plus `content-available` and the `done` ids when given, as an `alert` push with priority 10. A badge outside 0 to 9999, or a `done` that is not 1 to 20 valid thread ids, SHALL reach no APNs. The relay SHALL store and log neither.

#### Scenario: A badge rides on a push, a silent push carries only the badge and the stopped threads, and invalid values reach no APNs

- **WHEN** a relay runs with APNs settings and a mock APNs server, and an authenticated desktop with a proven phone in its room sends, in order: a `push` with a random 64-character hex token T, the thread id `w1:s1`, `sealed` S (a random 400-character base64url string) and `badge` 3; a `badge` with T and `badge` 0; a `badge` with T, `badge` 2 and `done` `["w1:s1","w1:s2"]`; then a `badge` with T and each of the badges -1, 1.5, "2" and 10000; a `push` with T, `w1:s1` and `badge` -1; and a `badge` with T, `badge` 1 and each of the `done` values `[]`, `"w1:s1"`, `[5]` and 21 ids
- **THEN** the mock receives exactly three requests, all `POST /3/device/<T>` with `apns-topic` `me.kirsteins.pi`, `apns-push-type` `alert` and `apns-priority` `10`
- **AND** the first body is `{"aps":{"alert":{"body":"A thread needs your attention."},"sound":"default","mutable-content":1,"badge":3},"thread":"w1:s1","sealed":S}`, the second is `{"aps":{"badge":0}}` and the third is `{"aps":{"badge":2,"content-available":1},"done":["w1:s1","w1:s2"]}`
- **AND** the desktop gets `{"type":"push-result","status":200}` three times and then `{"type":"push-result","status":400,"reason":"invalid"}` nine times
- **AND** the relay's log output contains neither T, S nor `w1:s2`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "a badge rides on a push a silent push carries only the badge and the stopped threads and invalid values reach no apns"`

### Requirement: Silent pushes have their own limit per room, apart from alerts

The relay SHALL allow each room a burst of 30 `badge` messages (`BADGE_BURST`), refilled at one per 10000 ms (`BADGE_REFILL_MS`). A `badge` over the limit SHALL reach no APNs, SHALL get `{"type":"push-result","status":429,"reason":"rate limited"}`, and SHALL NOT close the socket. A `badge` SHALL NOT spend from the alert limit of `push`, and a `push` SHALL NOT spend from the `badge` limit.

#### Scenario: An empty silent bucket refuses no alert, and alerts spend no silent pushes

- **WHEN** a relay runs with APNs settings and a mock APNs server, the desktop of room A sends 31 `badge` messages at once and then one `push`, and the desktop of room B sends 10 `push` messages at once, then an 11th `push`, and then one `badge`
- **THEN** room A gets 30 results with status 200, then `{"type":"push-result","status":429,"reason":"rate limited"}` for the 31st `badge`, then status 200 for its `push`, and its socket stays open
- **AND** room B gets 10 results with status 200, then the 429 `rate limited` result for its 11th `push`, then status 200 for its `badge`
- **AND** the mock receives exactly 42 requests
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/push.test.mjs "an empty silent bucket refuses no alert and alerts spend no silent pushes"`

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
