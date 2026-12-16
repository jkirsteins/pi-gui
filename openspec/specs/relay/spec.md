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

A phone SHALL connect with a phone id of 22 base64url characters that it keeps for its pairing. While a phone socket is in the room, a connection with the same phone id SHALL replace it, closing the old socket with code 4409 and reason `replaced`. Unless the desktop admitted it, a connection with another phone id SHALL be refused with code 4403 and reason `another phone connected`. The relay SHALL compare phone ids only with the sockets connected now, and keep no phone id after they are gone.

#### Scenario: The same phone replaces its socket, and another phone is refused

- **WHEN** an authenticated desktop that never sends `admit` or `drop` and phone P are in a room, a phone with another id connects, then P connects again with the same id, and then P's new socket closes and the other phone connects again
- **THEN** the other phone is closed with code 4403 and reason `another phone connected` within 1 second, P's socket stays open, and the desktop gets no message for it
- **AND** P's old socket is closed with code 4409 and reason `replaced`, P's new socket gets `desktop online`, the desktop gets `phone-joined` once more and no `phone-left`, and the desktop's next frame reaches only P's new socket
- **AND** after P's new socket closes, the desktop gets `phone-left`, and the other phone's new connection gets `desktop online` and the desktop gets `phone-joined`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "the same phone replaces its socket and another phone is refused"`

### Requirement: The phone learns the desktop's presence

The phone SHALL get `desktop online` or `desktop offline` as its first message, `desktop online` each time a desktop authenticates, and `desktop offline` when the room's authenticated desktop leaves.

#### Scenario: The desktop closes and comes back

- **WHEN** a desktop and a phone are in a room, the desktop closes its socket, and then a desktop authenticates with the same key
- **THEN** the phone gets `desktop offline` within 1 second of the close, and `desktop online` within 1 second of the new desktop's `ready`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "the phone learns at once when the desktop closes and when it comes back"`

#### Scenario: A phone joins while the desktop is away

- **WHEN** a phone joins a room with no desktop, and another phone joins a room whose only desktop is connected but has not authenticated
- **THEN** each phone gets `desktop offline` as its first message, within 1 second of connecting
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

The relay SHALL close a client that sends a frame of more than 65535 bytes with code 4413 and reason `frame too large`. It SHALL close a client that sends messages faster than its rate limit (a burst of 100, refilled at 50 per second) with code 4429 and reason `rate limited`.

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

### Requirement: The relay keeps no data

The relay SHALL NOT write frame contents, phone ids, admits or any other data to Durable Object storage. Once a room has no authenticated desktop or no phone, it SHALL have no alarm set.

#### Scenario: Nothing is stored after a session

- **WHEN** a desktop and phone A exchange frames that hold a random 32-byte marker, the desktop admits phone B, B takes over the room, the desktop drops B, A joins again, both leave, and the local runtime is stopped
- **THEN** no file in the runtime's persist folder holds the marker, as raw bytes or as hex, base64 or base64url text, and no file in its Durable Object folder (`v3/do/`) holds A's or B's phone id
- **AND** the room's SQLite file holds only the runtime's tables `__miniflare_do_name` and `_cf_METADATA`, and `metadata.sqlite` holds only `_cf_ALARM` with no row, so there is no key-value table (`_cf_KV`) and no table of the relay's own
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "the relay stores no frame contents and no state after everyone leaves"`

### Requirement: One command deploys the relay, and the docs explain it

The root command `pnpm relay:deploy` SHALL run `wrangler deploy` for `apps/relay`, whose config targets the custom domain `pi-relay.kirsteins.me` and no `workers.dev` URL. `apps/relay/README.md` SHALL document the protocol, every limit and close code with the values the code uses, how to self-host on another Cloudflare account, and the recorded live smoke run against `wss://pi-relay.kirsteins.me`. `docs/remote-architecture.md` SHALL link to it.

#### Scenario: The deploy command and config are right and build without a login

- **WHEN** the root and relay `package.json` files and `apps/relay/wrangler.jsonc` are read, and `wrangler deploy --dry-run` runs with an empty temporary home folder
- **THEN** `relay:deploy` is `pnpm --filter @pi-gui/relay run deploy`, the relay's `deploy` script is `wrangler deploy`, and the config has the Worker name `pi-relay`, the one route `pi-relay.kirsteins.me` with `custom_domain: true`, `workers_dev: false`, the `ROOM` binding to `Room` and the migration `v1` with `new_sqlite_classes: ["Room"]`
- **AND** the dry run exits 0, and the smoke client prints `RELAY_SMOKE_OK` and exits 0 against the relay on the local runtime
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "one command deploys the relay to pi-relay.kirsteins.me"`

#### Scenario: The readme documents the protocol, the limits, self-hosting and the live run

- **WHEN** `apps/relay/README.md`, `apps/relay/src/limits.ts` and `docs/remote-architecture.md` are read
- **THEN** the readme has the sections `## Protocol`, `## Limits`, `## Close codes`, `## Self-hosting` and `## Deployed run`
- **AND** the limits section has one row for each exported number in `limits.ts` with the same value, and the close codes section has one row for each close code and reason in `limits.ts`
- **AND** the self-hosting section names `wrangler login`, `routes` and `pnpm relay:deploy`
- **AND** the deployed run section has a date, `wss://pi-relay.kirsteins.me`, the smoke command, and output that holds `RELAY_SMOKE_OK`
- **AND** `docs/remote-architecture.md` links to `../apps/relay/README.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/readme.test.mjs "the readme documents the protocol, the limits, self-hosting and the live run"`

### Requirement: The desktop admits the phone that takes over the room

Only the authenticated desktop SHALL admit, with `{"type":"admit","phone":"<id>","ms":<n>}`. While the admit lasts, a phone with that id SHALL replace the connected phone, which is closed with code 4403 and reason `another phone connected`. An admit SHALL replace the earlier one and last `ms` milliseconds, at most 300000. The relay SHALL keep it only in the desktop socket's attachment. `ready` SHALL carry `"version":2`.

#### Scenario: A phone the desktop admits takes over the room, and no other phone can

- **WHEN** an authenticated desktop and phone A are in a room, A sends the text `{"type":"admit","phone":"<id of C>","ms":60000}`, phone C connects, the desktop sends `{"type":"admit","phone":"<id of B>","ms":60000}`, phone B connects, and then A connects again and C connects again
- **THEN** the desktop's `ready` is `{"type":"ready","phone":false,"version":2}`, and its first `phone-joined` is `{"type":"phone-joined"}`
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

The authenticated desktop SHALL be able to send `{"type":"drop","phone":"<phone id>"}`. When the connected phone socket has that id, the relay SHALL close it with code 4410 and reason `dropped`, and the desktop SHALL get `phone-left`. A drop for another id SHALL do nothing. The relay SHALL keep no record of a drop, so the same phone may connect again later.

#### Scenario: Drop closes only the matching phone

- **WHEN** an authenticated desktop and phone A are in a room, the desktop sends `drop` for another phone id, 500 milliseconds pass, the desktop sends `drop` for A's id, and then A connects again
- **THEN** after the first drop, A's socket stays open and the desktop gets no message
- **AND** after the second drop, A is closed with code 4410 and reason `dropped` within 1 second, and the desktop gets `phone-left`
- **AND** A's new connection gets `desktop online`, and the desktop gets `phone-joined`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "drop closes only the matching phone"`

### Requirement: The README records a live run of the bundle the hosted relay runs

Agents SHALL redeploy the hosted relay through the Cloudflare MCP tools with the bundle that `wrangler deploy --dry-run` builds, never with `wrangler login`. Checks SHALL never deploy. The README's `## Deployed run` SHALL record the deployed bundle's SHA-256 and the output of the smoke script against `wss://pi-relay.kirsteins.me` after that deploy. The smoke script SHALL check admit, handover and drop, and exit non-zero when one fails.

#### Scenario: The recorded run belongs to the current bundle and covers handover

- **WHEN** `pnpm relay:deploy --dry-run --outdir <temporary folder>` runs with an empty temporary home folder, and `apps/relay/README.md` is read
- **THEN** the last 64-character hex SHA-256 in the `## Deployed run` section equals the SHA-256 of the `worker.js` that the dry run built
- **AND** after that hash, the section has a code block with the command `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me`, optionally followed by flags, and the next code block's lines hold `phone replaced`, `other phone refused`, `admitted phone took over` and `phone dropped` in this order, hold no `RELAY_SMOKE_FAILED`, and end with `RELAY_SMOKE_OK`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "the deployed run records a live handover smoke run of the current bundle"`
