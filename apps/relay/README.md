# pi-gui relay

A Cloudflare Worker with one SQLite-backed Durable Object per room. It forwards opaque binary frames between one desktop and one phone. It reads no frame and logs nothing. It stores only the App Attest key of the room's last attested phone (see [App Attest](#app-attest)). The architecture is in [docs/remote-architecture.md](../../docs/remote-architecture.md).

## Protocol

Version 1 (the phone must prove itself, see below). URLs:

- Desktop: `wss://<host>/v1/rooms/<room id>/desktop`
- Phone: `wss://<host>/v1/rooms/<room id>/phone/<phone id>`

The room id is the unpadded base64url SHA-256 of the desktop's 32-byte Ed25519 relay key (43 characters, `^[A-Za-z0-9_-]{43}$`). The phone id is the first 16 bytes of SHA-256(`pi-remote-phone-id-v1\n` followed by the 16-byte pairing secret) as unpadded base64url (22 characters). It is the same for every connection of one pairing. An older phone core may use 16 random bytes instead. Other paths get HTTP 404, and a request without `Upgrade: websocket` gets HTTP 426.

**Frames.** Binary frames are data: one Noise message each, forwarded unchanged and with no header, in both directions. Text frames are control: the relay sends JSON objects with a `type` field, and clients send only `ping`, and from a desktop one `auth` message, then `admit`, `drop`, `push` and `badge`, and from a phone one proof (below). Any other text from a desktop is ignored (it still counts toward the rate limit), except that a desktop's first message must be `auth`. A phone's first message must be a proof.

**Heartbeat.** Every client sends the text `ping` as soon as its socket opens, and then every 5 seconds. The runtime answers `pong`, which clients ignore. The first `ping` matters: a socket that the relay closes before the client sent anything may not see the close code. A client with no `ping` for 15 seconds is closed with 4408.

**Desktop connection.**

1. Relay to desktop: `{"type":"challenge","nonce":"<43 base64url characters>"}`.
2. Desktop to relay, as its first message (a `ping` before it is fine): `{"type":"auth","key":"<base64url of the 32-byte public key>","signature":"<base64url of the 64-byte signature>"}`. The signature is Ed25519 over the UTF-8 bytes of `pi-relay-auth-v1\n<room id>\n<nonce>`. The key must hash to the room id. Anything else closes the socket with 4401.
3. Relay to desktop: `{"type":"ready","phone":<bool>,"known":"<phone id>"|null,"version":2}`. `known` is the id of the phone the room has stored, or `null` when it stores none. A relay without handover support sends no `version`, and an older relay sends no `known`. The relay also sends `{"type":"known","known":null}` while the desktop is connected, when a phone's `unpair` or an expiry deletes the stored phone. A desktop `drop` sends no `known` message. The desktop waits for `ready` before it sends data.
4. Relay to desktop: `{"type":"phone-joined"}` each time a phone socket joins, also when it replaces the same phone's old socket. `{"type":"phone-left"}` when the phone leaves and no new socket replaced it.
5. On `ready` with `phone: true`, on each `phone-joined` and on each `phone-left`, the desktop drops its Noise session with the phone. The phone's next frame starts a new handshake.
6. Desktop to relay, after `ready`: `{"type":"admit","phone":"<phone id>","ms":<n>}`. For `n` milliseconds, at most 300000 (`ADMIT_MAX_MS`), a phone with that id that connects replaces the connected phone, which is closed with 4403. An admit replaces the earlier one, and `ms` 0 or less ends it. The relay keeps it only in the desktop socket's attachment, never in storage. Text from a phone is never an admit.
   Phone to relay, after its proof: `{"type":"unpair"}`. The relay deletes the stored phone (when it is this proven phone), tells the desktop with `known` and closes the phone with 4410, so the desktop also gets `phone-left`. Any other text from a phone is ignored.
7. Desktop to relay: `{"type":"drop","phone":"<phone id>"}`. When the connected phone has that id, it is closed with 4410 and the desktop gets `phone-left`. The relay deletes the stored key of that phone id, whether or not it is connected, and ends the desktop's admit for that id, so the phone cannot prove itself again until a new admit and a new attestation. A drop for an id with no socket and no stored key does nothing.
8. Desktop to relay: `{"type":"push","token":"<APNs device token, lowercase hex>","thread":"<thread id>","sealed":"<optional sealed notice>"}`. `sealed` is 1 to 3000 base64url characters (`A-Z a-z 0-9 - _`): the notice's title and body, sealed by the desktop for the phone. The relay cannot open it and passes it on unchanged. The relay sends a notification with fixed generic text, the thread id and `sealed` to APNs (see [Push](#push)) and answers `{"type":"push-result","status":<n>}`, plus `"reason":"<text>"` when there is one: the APNs status and reason, `400` `invalid` for a token that is not 64 to 200 lowercase hex digits a thread that is not 1 to 200 characters, or a `sealed` that is present and not 1 to 3000 base64url characters, `429` `rate limited` over the room's push limit, `503` `not configured` without APNs settings, and `502` `unreachable` when APNs cannot be reached. Pushes are answered in order. Text from a phone is never a push.
   `push` may also carry `"badge":<integer 0 to 9999>`; the relay adds it as `aps.badge` (any other `badge` answers `400` `invalid`). The desktop also sends `{"type":"badge","token":"<token>","badge":<n>,"done":["<thread id>",...]}`: a silent update with no text and no sound. `done` is optional, 1 to 20 thread ids. It is answered with `push-result` like `push`, with its own room limit (`BADGE_BURST`, `BADGE_REFILL_MS`) that alerts do not spend and that does not spend alerts. The relay stores and logs neither the count nor the ids.
9. A desktop frame while no phone is connected is dropped. A new authenticated desktop replaces the old one, which is closed with 4409. A room has at most one desktop waiting for auth: a newer connection closes an older unauthenticated one with 4401.

**Phone connection.**

1. Early check: when a proven phone with another id is in the room and the desktop does not admit this id, the relay closes the new socket at once with 4403, with no challenge.
2. Relay to phone, as its first message: `{"type":"challenge","nonce":"<43 base64url characters>"}`.
3. Phone to relay, as its first message (a `ping` before it is fine), exactly one proof:
   - `{"type":"attest","key":"<key id>","attestation":"<attestation object>"}`: the first time the phone joins a room, with a new key.
   - `{"type":"assert","key":"<key id>","assertion":"<assertion object>"}`: every later connection, with the same key.
   - `{"type":"attest","key":"<key>","dev":true}` or `{"type":"assert","key":"<key>","dev":true}`: the development proof, with no Apple data. Only a development relay accepts it.

   Binary values are unpadded base64url. `key` matches `^[A-Za-z0-9_-]{22,43}$`. An App Attest key id is the SHA-256 of the public key (43 characters).

4. **Client data** is the UTF-8 text `pi-relay-phone-v1\n<room id>\n<phone id>\n<nonce>`. The App Attest `clientDataHash` is its SHA-256. Room `room-1`, phone `WH2zbxNIaypRgFiPHCdroA` and a nonce of 43 `C` characters give `33f2f757a70e3f6ecc474fa352f353caa76a44b7ca80881489822c240660a314`.
5. The relay checks in this order. The first failure closes the socket, and the desktop gets no message:

   | Check                                                                                                                     | Close                      |
   | ------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
   | Not a text JSON object with `type` `attest` or `assert` and a valid `key` (binary frame, other text)                      | 4441 `proof missing`       |
   | Has a `dev` field (any value) and the relay is not in development mode                                                    | 4445 `bypass refused`      |
   | Has a `dev` field whose value is not `true` (development mode)                                                            | 4441 `proof missing`       |
   | `attest`: the desktop does not admit this phone id now                                                                    | 4446 `not admitted`        |
   | `attest` (not dev): the attestation fails a check in [App Attest](#app-attest)                                            | 4442 `attestation invalid` |
   | `assert`: no stored row for this phone id, a different `key`, or a dev proof for a row with a public key (or the reverse) | 4447 `not paired`          |
   | `assert` (not dev): the counter is not above the stored counter (checked before the signature)                            | 4444 `assertion replayed`  |
   | `assert` (not dev): bad CBOR, wrong app id hash or bad signature                                                          | 4443 `assertion invalid`   |

6. After an accepted proof the socket is the room's **proven phone**. Only a proven phone is the room's phone: a socket that has not proven itself gets no presence, the desktop gets no `phone-joined` for it, `ready` reports no phone for it, and no frame passes to or from it.
7. Relay to phone, as its first message after the proof: `{"type":"presence","desktop":"online"}` or `{"type":"presence","desktop":"offline"}`. Relay to desktop: `{"type":"phone-joined"}`.
8. Relay to phone: `{"type":"presence","desktop":"online"}` each time a desktop authenticates, including a replacement. The phone starts a new Noise handshake after each `online`. Relay to phone: `{"type":"presence","desktop":"offline"}` when the authenticated desktop leaves and no other one is in the room.
9. Phone to relay: binary data, forwarded to the authenticated desktop or dropped when there is none.
10. A room holds one phone. A connection with the same phone id replaces the old socket (closed with 4409) once its proof is accepted. A connection with another phone id is refused with 4403 while a proven phone socket is open, unless the desktop admitted that id.
11. Close codes on the phone side: 4409 is final (do not reconnect). 4403 is final for automatic retries: show it, and try again only when the app comes to the foreground. 4445, 4446 and 4447 end the pairing (the phone shows it as refused or revoked). 4408, 4410, 4413, 4429 and 4441 to 4444: reconnect with backoff. After 4410 the next connection is closed with 4447.

A phone holds the room while its app is connected. A new phone takes over the room only while the desktop admits its id, which the desktop does while the pairing code's one-time secret is valid and unused, and only with a valid attestation. Without an admit, the old phone must be closed or revoked first.

## Limits

| Name                   | Value      | Meaning                                                       |
| ---------------------- | ---------- | ------------------------------------------------------------- |
| `MAX_FRAME_BYTES`      | 65535      | Largest frame in bytes, in both directions                    |
| `RATE_BURST`           | 100        | Messages a client may send at once (token bucket size)        |
| `RATE_PER_SECOND`      | 50         | Messages per second that refill the bucket                    |
| `PING_INTERVAL_MS`     | 5000       | How often a client sends `ping`                               |
| `HEARTBEAT_TIMEOUT_MS` | 15000      | A client with no `ping` for this long is closed               |
| `HEARTBEAT_CHECK_MS`   | 10000      | How often the relay checks while a desktop and phone are in   |
| `ADMIT_MAX_MS`         | 300000     | Longest time one admit lasts                                  |
| `PUSH_BURST`           | 10         | Pushes a room may send at once (token bucket size)            |
| `PUSH_REFILL_MS`       | 60000      | Milliseconds that refill one push of the room's bucket        |
| `BADGE_BURST`          | 30         | Silent `badge` pushes a room may send at once (own bucket)    |
| `BADGE_REFILL_MS`      | 10000      | Milliseconds that refill one silent push of the room's bucket |
| `PHONE_IDLE_MS`        | 2592000000 | A stored phone not seen for this long (30 days) is forgotten  |

The two rate rows count per attested device (its key) for a phone, and per socket for a desktop and for a phone that has not proven itself. A new socket of the same device goes on with the same bucket, so a reconnect does not refill it. A device has one live socket: a new socket of the same phone id replaces the old one.

## Close codes

| Code | Reason                    | When                                                                |
| ---- | ------------------------- | ------------------------------------------------------------------- |
| 4401 | `auth failed`             | A desktop failed the challenge, or a newer desktop pushed it off    |
| 4403 | `another phone connected` | A phone with another phone id tried to join                         |
| 4408 | `heartbeat timeout`       | No `ping` for 15 seconds                                            |
| 4409 | `replaced`                | A newer socket of the same desktop key or phone id took over        |
| 4410 | `dropped`                 | The desktop dropped this phone (Revoke)                             |
| 4413 | `frame too large`         | A frame was over 65535 bytes                                        |
| 4429 | `rate limited`            | A client sent messages faster than its rate limit                   |
| 4441 | `proof missing`           | A phone's first message was no proof                                |
| 4442 | `attestation invalid`     | An attestation failed a check                                       |
| 4443 | `assertion invalid`       | An assertion had bad CBOR, the wrong app id or a bad signature      |
| 4444 | `assertion replayed`      | An assertion's counter was not above the stored counter             |
| 4445 | `bypass refused`          | A development proof reached a relay that is not in development mode |
| 4446 | `not admitted`            | An attestation came for a phone id the desktop does not admit       |
| 4447 | `not paired`              | An assertion came for a phone with no matching stored key           |

## App Attest

The relay accepts a new phone only with an Apple App Attest attestation, and a paired phone only with an assertion by the attested key. Apple attests that the key lives in the Secure Enclave of a genuine device and belongs to a genuine copy of the app, with no account and no personal data.

**What the relay checks** (`src/attest.ts`, WebCrypto, no library), for an attestation:

1. The CBOR object has `fmt` `apple-appattest`, two certificates (leaf, intermediate) and `authData`.
2. The leaf is signed by the intermediate and the intermediate by Apple's App Attestation Root CA (built in, SHA-256 `1cb9823ba28ba6ad2d33a006941de2ae4f513ef1d4e831b9f7e0fa7b6242c932`), all valid now.
3. `SHA-256(authData || SHA-256(client data))` equals the nonce in the leaf's extension `1.2.840.113635.100.8.2`.
4. The SHA-256 of the leaf's public key equals `key`.
5. `authData` names the app id `FN5YR78T7X.me.kirsteins.pi` (`APP_ID`), has counter 0, the environment `appattestdevelop` or `appattest` (the relay accepts both), and a credential id equal to `key`.

The receipt is ignored. An assertion is checked the same way: the signature over `SHA-256(authenticatorData || SHA-256(client data))` verifies with the stored public key, `authenticatorData` names the app id, and its counter is above the stored counter. A fork of the app with another app id must change `TEAM_ID` and `BUNDLE_ID` in `src/attest.ts`, which build `APP_ID`.

**What a room stores.** One SQLite table `phone` with at most one row (`id` is always 1): the last attested phone's id, its key id, its 65-byte public key (NULL for a development key) and the last accepted assertion counter. A second table `seen` holds one row, the phone id and `at`, the time in ms the phone was last seen: an accepted proof and the proven phone's leaving set it, and a stored phone with no `seen` row counts as seen now. A room whose stored phone has no proven socket and was not seen for `PHONE_IDLE_MS` forgets it when a socket connects or the desktop sends text. An accepted attestation replaces the row at once, an accepted assertion raises the counter, and a `drop` for the phone id, an `unpair` or an expiry deletes the row and its `seen` row. The relay stores no frame, no admit, no nonce, no rate bucket and no IP address.

**Development mode.** A relay is in development mode only when its `RELAY_MODE` variable is exactly `development`. It then accepts the development proof (no Apple data) under the same admit and stored-key rules, and trusts the extra root in `APP_ATTEST_TEST_ROOT` (standard base64 of a DER certificate, used by tests that make their own certificate authority). Any other value or none is production: a proof with a `dev` field is closed with 4445 and `APP_ATTEST_TEST_ROOT` is ignored. `pnpm --filter @pi-gui/relay dev` and the test helper set `RELAY_MODE` through `wrangler dev --var`. `wrangler.jsonc` has no `vars`, so a deployed relay runs in production mode. A development relay also takes the variable `PHONE_IDLE_MS` (a positive whole number of milliseconds) in place of the 30 days, for tests. Never set `RELAY_MODE` on a public relay.

## Develop and test

```sh
pnpm install
pnpm --filter @pi-gui/relay dev
pnpm --filter @pi-gui/relay test
node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "<test name>"
pnpm --filter @pi-gui/relay run types   # after a wrangler.jsonc change
```

`pnpm --filter @pi-gui/relay dev` runs a development relay on `ws://localhost:8787`. To pair the iOS simulator (which has no App Attest and sends the development proof), set the desktop's relay URL to `ws://localhost:8787` in `Settings -> Phone access` and pair as usual. A production relay, such as the hosted one, refuses the simulator with 4445.

The tests run the Worker in the local Workers runtime through `wrangler dev`. They need no login and never deploy.

## Load test

`apps/relay/test/load.test.mjs` starts one local relay in the Workers runtime and pairs 100 rooms in parallel. In every room it sends 40 frames of 1000 bytes each way and checks that each frame arrives in its own room, in order and unchanged. Then it checks the limits: in a third of the rooms the phone sends a frame over `MAX_FRAME_BYTES` and is closed with 4413, and in another third the phone sends 200 small frames at once and is closed with 4429 after the burst got through. In the last third, the control rooms, both sides stay connected and exchange 40 more frames.

Run on 2026-12-22 on an Apple M1 Max (10 cores) with wrangler 4.173.1:

```sh
node apps/relay/test/load.test.mjs
```

```text
RELAY_LOAD_OK rooms=100 pair_ms=2272 forward_ms=1394 limits_ms=584 control_ms=450
```

## Push

On `push` from the authenticated desktop, the relay posts to `https://<APNs host>/3/device/<token>` with `apns-topic` `me.kirsteins.pi`, `apns-push-type` `alert`, `apns-priority` `10` and the body `{"aps":{"alert":{"title":"pi-gui","body":"A thread needs your attention."},"sound":"default"},"thread":"<thread id>"}`. With `sealed`, the body is `{"aps":{"alert":{"title":"pi-gui","body":"A thread needs your attention."},"sound":"default","mutable-content":1},"thread":"<thread id>","sealed":"<sealed>"}`, and the phone's notification extension opens `sealed`. A `badge` message posts `{"aps":{"badge":<n>}}`, or with `done` `{"aps":{"badge":<n>,"content-available":1},"done":[...]}`, also as `alert` with priority `10`. The visible text is fixed: only the thread id and `sealed` come from the request. The request is signed with an ES256 JWT (`kid` the key id, `iss` the team id `FN5YR78T7X`), reused for 30 minutes.

Settings, all Worker secrets:

- `APNS_KEY`: the APNs auth key, the `.p8` file's PEM text or its base64 body.
- `APNS_KEY_ID`: its key id.
- `APNS_ENVIRONMENT`: `production` (`api.push.apple.com`) or `sandbox` (`api.sandbox.push.apple.com`).
- `APNS_ORIGIN`: replaces the APNs origin. Only tests set it.

With a setting missing or invalid, push is off (`503`). The push limit belongs to the room and lives in memory, like the message buckets, so it refills when the room's Durable Object sleeps. The relay stores no token, no thread id and no sealed notice, and logs none of them.

## Deploy

`pnpm relay:deploy` runs `wrangler deploy` in `apps/relay`. It creates the Worker `pi-relay`, the Durable Object namespace for `Room` (migration `v1`), and the custom domain `pi-relay.kirsteins.me` with its DNS record and certificate. There is no `workers.dev` URL.

## Self-hosting

On another Cloudflare account:

1. `pnpm install`
2. `pnpm --filter @pi-gui/relay exec wrangler login` (set `CLOUDFLARE_ACCOUNT_ID` when the login has several accounts)
3. In `apps/relay/wrangler.jsonc`, change the `routes` pattern to a domain in a zone on that account, or set `workers_dev` to `true` and remove `routes`.
4. `pnpm --filter @pi-gui/relay run types`
5. `pnpm relay:deploy`

To turn on push, set the three secrets (key id and environment are not secret, but secrets keep them out of the config):

```sh
pnpm --filter @pi-gui/relay exec wrangler secret put APNS_KEY < AuthKey_XXXXXXXXXX.p8
echo XXXXXXXXXX | pnpm --filter @pi-gui/relay exec wrangler secret put APNS_KEY_ID
echo production | pnpm --filter @pi-gui/relay exec wrangler secret put APNS_ENVIRONMENT
```

A deployed relay runs in production mode. Do not set `RELAY_MODE` and do not add `vars` to the config. If you use another app id, change `TEAM_ID` and `BUNDLE_ID` in `src/attest.ts`. Then point the desktop's relay URL at the new host.

## Deployed run

First deploy, 2026-12-14: the relay was deployed through the Cloudflare API (Cloudflare MCP tools), not `wrangler deploy`, with the bundle that `wrangler deploy --dry-run --outdir /tmp/pi-relay-bundle` builds without a login. SHA-256 of that `worker.js`: `2042fe6772cc017824a7210c47dc83cd5c8f0ed4e0c34eb74dac264f50ec61b6`.

Steps:

1. Built the bundle with the dry run above.
2. Checked that no `pi-relay` Worker, DNS record or Workers domain for `pi-relay.kirsteins.me` existed.
3. Uploaded `worker.js` with the `ROOM` Durable Object binding and migration `v1` (`new_sqlite_classes: ["Room"]`).
4. Turned the `workers.dev` URL and preview URLs off.
5. Attached the custom domain `pi-relay.kirsteins.me` to the Worker with the Workers domains API.
6. Waited until `https://pi-relay.kirsteins.me/` answered 404.

Only the Worker `pi-relay` and its Durable Object namespace were added to the account. Nothing that existed was changed.

Update, 2026-12-15: the relay now answers a client's own close, so a close ends in milliseconds with code 1000. This was a script update through the Cloudflare API with a new bundle from `wrangler deploy --dry-run --outdir`. SHA-256 of that `worker.js`: `37217ef03eea3d59534de84ec0b7d822a2186630fb01026043b5899d5de9440d`. The upload had the same `ROOM` binding and no migration, because `v1` was already applied. `workers.dev` stayed off and the custom domain was not touched.

Smoke run (after the update):

```sh
node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20
```

```text
desktop ready
idle 20 s
phone got online
phone -> desktop ok
desktop -> phone ok
phone replaced
phone got offline
RELAY_SMOKE_OK
```

Update, 2026-12-15: the relay now supports phone handover: `admit`, `drop`, close code 4410 and `"version":2` in `ready`. This was a script update through the Cloudflare API (Cloudflare MCP tools) with a new bundle from `wrangler deploy --dry-run --outdir`, never `wrangler login` or `wrangler deploy`. SHA-256 of that `worker.js`: `24fd73533f385ee787acb5fd89f082d3ee672582b51f7b322c5dfd009759f3b3`. The upload had the same `ROOM` binding and no migration, because `v1` was already applied. `workers.dev` and preview URLs stayed off (checked after the upload) and the custom domain was not touched.

Smoke run (after the update):

```sh
node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20
```

```text
desktop ready
idle 20 s
phone got online
phone -> desktop ok
desktop -> phone ok
phone replaced
other phone refused
admitted phone took over
phone dropped
phone got offline
RELAY_SMOKE_OK
```

Update, 2026-12-16: phones must now prove themselves with Apple App Attest (TASK-360.16). The hosted relay runs in production mode: it has no `vars`, so it refuses the development proof and ignores test roots. This was a script update through the Cloudflare API (Cloudflare MCP tools) with the bundle that `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` builds, never `wrangler login` or `wrangler deploy`. SHA-256 of that `worker.js`: `b96b0a96886b71344c4b2818759f8060e03f266e544426426871102ae073b44c`. The upload had the one `ROOM` binding (read back from the script settings), no vars and no migration, because `v1` was already applied. `workers.dev` and preview URLs stayed off and the custom domain was not touched.

Smoke run (after the update):

```sh
node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20
```

```text
desktop ready
idle 20 s
unproven phone refused
bypass refused
test attestation refused
unpaired phone refused
desktop got no phone
RELAY_SMOKE_OK
```

Update, 2026-12-16 (review fixes): `drop` now ends the desktop's admit for that phone id, and in production any proof with a `dev` field is closed with 4445. This was a script update through the Cloudflare API (Cloudflare MCP tools) with the bundle that `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` builds, never `wrangler login` or `wrangler deploy`. SHA-256 of that `worker.js`: `c1ee205e2c3380727a6e010de7495f13d215da4bbba19a156d06234c4730e337`. The upload had the one `ROOM` binding (read back from the script settings), no vars and no migration. `workers.dev` and preview URLs stayed off and the custom domain was not touched.

Smoke run (after the update):

```sh
node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20
```

```text
desktop ready
idle 20 s
unproven phone refused
bypass refused
test attestation refused
unpaired phone refused
desktop got no phone
RELAY_SMOKE_OK
```

Update, 2026-12-21: the relay now sends a desktop's `push` to APNs (TASK-360.12). This was a script update through the Cloudflare API (Cloudflare MCP tools) with the bundle that `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` builds, never `wrangler login` or `wrangler deploy`. SHA-256 of that `worker.js`: `63636e647085a7a74b3ffe48d1f532f40f9a997e9cf89fc83d6e58d5ab810644`.

Steps:

1. Set the Worker secrets `APNS_KEY` (the APNs auth key, read from the login keychain inside the one call that set it), `APNS_KEY_ID` and `APNS_ENVIRONMENT` (`production`, as TestFlight builds use) through the secrets API. Only the names are recorded here.
2. Uploaded `worker.js` with the one `ROOM` binding, no vars, no migration and `keep_bindings: ["secret_text"]`.
3. Read back: the secrets `APNS_ENVIRONMENT`, `APNS_KEY` and `APNS_KEY_ID` are still listed, `workers.dev` and preview URLs are off, and the custom domain `pi-relay.kirsteins.me` was not touched.

Smoke run (after the update). `--push` sends a push with a random device token; APNs answers `BadDeviceToken` only after it accepted the JWT and the topic:

```sh
node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push
```

```text
desktop ready
idle 20 s
unproven phone refused
bypass refused
test attestation refused
unpaired phone refused
desktop got no phone
push reached APNs
RELAY_SMOKE_OK
```

Update, 2026-12-21 (review fixes): `apnsSettings` accepts only `production` or `sandbox` and turns push off for a key that does not import as a P-256 PKCS#8 key, and a full push bucket keeps no elapsed time. This was a script update through the Cloudflare API (Cloudflare MCP tools) with the bundle that `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` builds, never `wrangler login` or `wrangler deploy`. SHA-256 of that `worker.js`: `df33eabc0111091fb00809ed2cba28058a450538c131286c478f4c1b45edf15d`. The upload had the one `ROOM` binding, no vars, no migration and `keep_bindings: ["secret_text"]`, so the secrets `APNS_ENVIRONMENT`, `APNS_KEY` and `APNS_KEY_ID` were kept and not set again. Read back after the upload: those three secrets and `ROOM` are the bindings, `workers.dev` and preview URLs are off, and the custom domain `pi-relay.kirsteins.me` was not touched.

Smoke run (after the update):

```sh
node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push
```

```text
desktop ready
idle 20 s
unproven phone refused
bypass refused
test attestation refused
unpaired phone refused
desktop got no phone
push reached APNs
RELAY_SMOKE_OK
```

Update, 2026-12-22: the relay forwards a desktop's `sealed` notice to APNs with `mutable-content` (phone notification fixes). This was a script update through the Cloudflare API (Cloudflare MCP tools) with the bundle that `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` builds, never `wrangler login` or `wrangler deploy`. SHA-256 of that `worker.js`: `dc7794289295630435050ce7d3ee36af3698148f9c65b8dba1c42ceef0a4458c`. The upload had the one `ROOM` binding, no vars, no migration and `keep_bindings: ["secret_text"]`, so the secrets `APNS_ENVIRONMENT`, `APNS_KEY` and `APNS_KEY_ID` were kept and not set again. Read back after the upload: those three secrets and `ROOM` are the bindings, `workers.dev` and preview URLs are off, and the custom domain `pi-relay.kirsteins.me` was not touched.

Smoke run (after the update):

```sh
node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push
```

```text
desktop ready
idle 20 s
unproven phone refused
bypass refused
test attestation refused
unpaired phone refused
desktop got no phone
push reached APNs
RELAY_SMOKE_OK
```

Update, 2026-12-24: the relay forwards a desktop's `badge` count on `push` and sends silent `badge` pushes with their own room limit (phone app icon badge). This was a script update through the Cloudflare API (Cloudflare MCP tools) with the bundle that `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` builds, never `wrangler login` or `wrangler deploy`. SHA-256 of that `worker.js`: `777af99bb80581844dcfe70bb2bb4e6690f40dc8c13e23bf6f499a82dd7ec013`. The upload had the one `ROOM` binding, no vars, no migration and `keep_bindings: ["secret_text"]`, so the secrets `APNS_ENVIRONMENT`, `APNS_KEY` and `APNS_KEY_ID` were kept and not set again. Read back after the upload: those three secrets and `ROOM` are the bindings, `workers.dev` and preview URLs are off, and the custom domain `pi-relay.kirsteins.me` was not touched.

Smoke run (after the update):

```sh
node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push
```

```text
desktop ready
idle 20 s
unproven phone refused
bypass refused
test attestation refused
unpaired phone refused
desktop got no phone
push reached APNs
RELAY_SMOKE_OK
```

Update, 2026-12-26: the relay tells the desktop which phone it knows (`known` in `ready`, and a `known` message), accepts `{"type":"unpair"}` from the proven phone, and forgets a phone it has not seen for 30 days (`PHONE_IDLE_MS`, a second table `seen`). This was a script update through the Cloudflare API (Cloudflare MCP tools) with the bundle that `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` builds, never `wrangler login` or `wrangler deploy`. SHA-256 of that `worker.js`: `367af6e6f954d51fca7280bd663b1a7d872d99dc73079a4133f1454a03903324`. The upload had the one `ROOM` binding, no vars, no migration (the `phone` table is unchanged and `seen` is created in SQL by the existing class) and `keep_bindings: ["secret_text"]`, so the secrets `APNS_ENVIRONMENT`, `APNS_KEY` and `APNS_KEY_ID` were kept and not set again. Read back after the upload: those three secrets and `ROOM` are the bindings, `workers.dev` and preview URLs are off, and the custom domain `pi-relay.kirsteins.me` was not touched. The new version is `62d1b11c-275d-4f13-882a-90e4f17c138a` (number 13). The first smoke run, a few seconds after the upload, still saw the old `ready`; it passed on the next run after about ten seconds.

Rollback: create a deployment of the previous version, `014ac6b1-df7c-4c24-a7ac-025bd81c1230` (number 12), at 100%: `POST /accounts/<account>/workers/scripts/pi-relay/deployments` with `{"strategy":"percentage","versions":[{"version_id":"014ac6b1-df7c-4c24-a7ac-025bd81c1230","percentage":100}]}`. The old code never reads or writes `seen`, and rows an `unpair` or an expiry deleted stay deleted.

Smoke run (after the update):

```sh
node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push
```

```text
desktop ready
idle 20 s
unproven phone refused
bypass refused
test attestation refused
unpaired phone refused
desktop got no phone
push reached APNs
RELAY_SMOKE_OK
```

Update, 2026-12-26: the generic phone push has no title, only its body (user-visible text no longer names the app). This was a script update through the Cloudflare API (Cloudflare MCP tools) with the bundle that `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` builds, never `wrangler login` or `wrangler deploy`. SHA-256 of that `worker.js`: `ff7531ff88f92b20102c46eb4a3dca912a04b3aa82f8c68e7631428854276ac8`. The upload had the one `ROOM` binding, no vars, no migration and `keep_bindings: ["secret_text"]`, so the secrets `APNS_ENVIRONMENT`, `APNS_KEY` and `APNS_KEY_ID` were kept and not set again. Read back after the upload: those three secrets and `ROOM` are the bindings, `workers.dev` and preview URLs are off, and the custom domain `pi-relay.kirsteins.me` was not touched.

Smoke run (after the update):

```sh
node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push
```

```text
desktop ready
idle 20 s
unproven phone refused
bypass refused
test attestation refused
unpaired phone refused
desktop got no phone
push reached APNs
RELAY_SMOKE_OK
```

Update, 2026-12-26 (merge with jk): version 14 (`48f9876b-90ac-4839-88b7-073556b0b7d8`, the title-less push above) was deployed from `jk` after version 13, so it ran without `known`, `unpair` and the idle expiry. This update deploys the merge of both: the title-less push and the known-phone code. This was a script update through the Cloudflare API (Cloudflare MCP tools) with the bundle that `pnpm relay:deploy --dry-run --outdir <folder>` builds, never `wrangler login` or `wrangler deploy`. SHA-256 of that `worker.js`: `9c550c5c6493f9b524834f1fa3dfc3bc104bce6ada923ce3ed2f7a965eb197e2`. The upload had the one `ROOM` binding, no vars, no migration and `keep_bindings: ["secret_text"]`. Read back after the upload: the three APNs secrets and `ROOM` are the bindings, `workers.dev` and preview URLs are off, and the custom domain `pi-relay.kirsteins.me` was not touched. The new version is `870b9c45-1722-4bdb-9006-f39f0769a9f2` (number 15). Rollback: a deployment of version 14, `48f9876b-90ac-4839-88b7-073556b0b7d8`, at 100%, with the same call as for version 12 above.

Smoke run (after the update):

```sh
node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push
```

```text
desktop ready
idle 20 s
unproven phone refused
bypass refused
test attestation refused
unpaired phone refused
desktop got no phone
push reached APNs
RELAY_SMOKE_OK
```
