## MODIFIED Requirements

### Requirement: A room holds one phone

A phone SHALL connect with a phone id of 22 base64url characters that it keeps for its pairing. While a phone socket is in the room, a connection with the same phone id SHALL replace it, closing the old socket with code 4409 and reason `replaced`. Unless the desktop admitted it, a connection with another phone id SHALL be refused with code 4403 and reason `another phone connected`. The relay SHALL compare phone ids only with the sockets connected now, and keep no phone id after they are gone.

#### Scenario: The same phone replaces its socket, and another phone is refused

- **WHEN** an authenticated desktop that never sends `admit` or `drop` and phone P are in a room, a phone with another id connects, then P connects again with the same id, and then P's new socket closes and the other phone connects again
- **THEN** the other phone is closed with code 4403 and reason `another phone connected` within 1 second, P's socket stays open, and the desktop gets no message for it
- **AND** P's old socket is closed with code 4409 and reason `replaced`, P's new socket gets `desktop online`, the desktop gets `phone-joined` once more and no `phone-left`, and the desktop's next frame reaches only P's new socket
- **AND** after P's new socket closes, the desktop gets `phone-left`, and the other phone's new connection gets `desktop online` and the desktop gets `phone-joined`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "the same phone replaces its socket and another phone is refused"`

### Requirement: The relay keeps no data

The relay SHALL NOT write frame contents, phone ids, admits or any other data to Durable Object storage. Once a room has no authenticated desktop or no phone, it SHALL have no alarm set.

#### Scenario: Nothing is stored after a session

- **WHEN** a desktop and phone A exchange frames that hold a random 32-byte marker, the desktop admits phone B, B takes over the room, the desktop drops B, A joins again, both leave, and the local runtime is stopped
- **THEN** no file in the runtime's persist folder holds the marker, as raw bytes or as hex, base64 or base64url text, and no file in its Durable Object folder (`v3/do/`) holds A's or B's phone id
- **AND** the room's SQLite file holds only the runtime's tables `__miniflare_do_name` and `_cf_METADATA`, and `metadata.sqlite` holds only `_cf_ALARM` with no row, so there is no key-value table (`_cf_KV`) and no table of the relay's own
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "the relay stores no frame contents and no state after everyone leaves"`

## ADDED Requirements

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
