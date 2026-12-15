# pi-gui relay

A Cloudflare Worker with one SQLite-backed Durable Object per room. It forwards opaque binary frames between one desktop and one phone. It reads no frame, stores nothing, and logs nothing. The architecture is in [docs/remote-architecture.md](../../docs/remote-architecture.md).

## Protocol

Version 1. URLs:

- Desktop: `wss://<host>/v1/rooms/<room id>/desktop`
- Phone: `wss://<host>/v1/rooms/<room id>/phone/<phone id>`

The room id is the unpadded base64url SHA-256 of the desktop's 32-byte Ed25519 relay key (43 characters, `^[A-Za-z0-9_-]{43}$`). The phone id is the first 16 bytes of SHA-256(`pi-remote-phone-id-v1\n` followed by the 16-byte pairing secret) as unpadded base64url (22 characters). It is the same for every connection of one pairing. An older phone core may use 16 random bytes instead. Other paths get HTTP 404, and a request without `Upgrade: websocket` gets HTTP 426.

**Frames.** Binary frames are data: one Noise message each, forwarded unchanged and with no header, in both directions. Text frames are control: the relay sends JSON objects with a `type` field, and clients send only `ping` and, from a desktop, one `auth` message, then `admit` and `drop` (below). Any other text from a client is ignored (it still counts toward the rate limit), except that a desktop's first message must be `auth`.

**Heartbeat.** Every client sends the text `ping` as soon as its socket opens, and then every 5 seconds. The runtime answers `pong`, which clients ignore. The first `ping` matters: a socket that the relay closes before the client sent anything may not see the close code. A client with no `ping` for 15 seconds is closed with 4408.

**Desktop connection.**

1. Relay to desktop: `{"type":"challenge","nonce":"<43 base64url characters>"}`.
2. Desktop to relay, as its first message (a `ping` before it is fine): `{"type":"auth","key":"<base64url of the 32-byte public key>","signature":"<base64url of the 64-byte signature>"}`. The signature is Ed25519 over the UTF-8 bytes of `pi-relay-auth-v1\n<room id>\n<nonce>`. The key must hash to the room id. Anything else closes the socket with 4401.
3. Relay to desktop: `{"type":"ready","phone":true,"version":2}` or `{"type":"ready","phone":false,"version":2}`. A relay without handover support sends no `version`. The desktop waits for `ready` before it sends data.
4. Relay to desktop: `{"type":"phone-joined"}` each time a phone socket joins, also when it replaces the same phone's old socket. `{"type":"phone-left"}` when the phone leaves and no new socket replaced it.
5. On `ready` with `phone: true`, on each `phone-joined` and on each `phone-left`, the desktop drops its Noise session with the phone. The phone's next frame starts a new handshake.
6. Desktop to relay, after `ready`: `{"type":"admit","phone":"<phone id>","ms":<n>}`. For `n` milliseconds, at most 300000 (`ADMIT_MAX_MS`), a phone with that id that connects replaces the connected phone, which is closed with 4403. An admit replaces the earlier one, and `ms` 0 or less ends it. The relay keeps it only in the desktop socket's attachment, never in storage. Text from a phone is never an admit.
7. Desktop to relay: `{"type":"drop","phone":"<phone id>"}`. When the connected phone has that id, it is closed with 4410 and the desktop gets `phone-left`. A drop for another id does nothing, and the relay keeps no record of it.
8. A desktop frame while no phone is connected is dropped. A new authenticated desktop replaces the old one, which is closed with 4409. A room has at most one desktop waiting for auth: a newer connection closes an older unauthenticated one with 4401.

**Phone connection.**

1. Relay to phone, as its first message: `{"type":"presence","desktop":"online"}` or `{"type":"presence","desktop":"offline"}`.
2. Relay to phone: `{"type":"presence","desktop":"online"}` each time a desktop authenticates, including a replacement. The phone starts a new Noise handshake after each `online`.
3. Relay to phone: `{"type":"presence","desktop":"offline"}` when the authenticated desktop leaves and no other one is in the room.
4. Phone to relay: binary data, forwarded to the authenticated desktop or dropped when there is none.
5. A room holds one phone. A connection with the same phone id replaces the old socket (closed with 4409). A connection with another phone id is refused with 4403 while a phone socket is open, unless the desktop admitted that id. The phone id is not a credential: the phone is proven by its Noise session.
6. Close codes on the phone side: 4409 is final (do not reconnect). 4403 is final for automatic retries: show it, and try again only when the app comes to the foreground. 4408, 4410, 4413 and 4429: reconnect with backoff. After 4410 the next handshake tells the phone whether it was revoked.

A phone holds the room while its app is connected. A new phone takes over the room only while the desktop admits its id, which the desktop does while the pairing code's one-time secret is valid and unused. Without an admit, the old phone must be closed or revoked first.

## Limits

| Name                   | Value  | Meaning                                                     |
| ---------------------- | ------ | ----------------------------------------------------------- |
| `MAX_FRAME_BYTES`      | 65535  | Largest frame in bytes, in both directions                  |
| `RATE_BURST`           | 100    | Messages a client may send at once (token bucket size)      |
| `RATE_PER_SECOND`      | 50     | Messages per second that refill the bucket                  |
| `PING_INTERVAL_MS`     | 5000   | How often a client sends `ping`                             |
| `HEARTBEAT_TIMEOUT_MS` | 15000  | A client with no `ping` for this long is closed             |
| `HEARTBEAT_CHECK_MS`   | 10000  | How often the relay checks while a desktop and phone are in |
| `ADMIT_MAX_MS`         | 300000 | Longest time one admit lasts                                |

## Close codes

| Code | Reason                    | When                                                             |
| ---- | ------------------------- | ---------------------------------------------------------------- |
| 4401 | `auth failed`             | A desktop failed the challenge, or a newer desktop pushed it off |
| 4403 | `another phone connected` | A phone with another phone id tried to join                      |
| 4408 | `heartbeat timeout`       | No `ping` for 15 seconds                                         |
| 4409 | `replaced`                | A newer socket of the same desktop key or phone id took over     |
| 4410 | `dropped`                 | The desktop dropped this phone (Revoke)                          |
| 4413 | `frame too large`         | A frame was over 65535 bytes                                     |
| 4429 | `rate limited`            | A client sent messages faster than its rate limit                |

## Develop and test

```sh
pnpm install
pnpm --filter @pi-gui/relay run dev
pnpm --filter @pi-gui/relay test
node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "<test name>"
pnpm --filter @pi-gui/relay run types   # after a wrangler.jsonc change
```

The tests run the Worker in the local Workers runtime through `wrangler dev`. They need no login and never deploy.

## Deploy

`pnpm relay:deploy` runs `wrangler deploy` in `apps/relay`. It creates the Worker `pi-relay`, the Durable Object namespace for `Room` (migration `v1`), and the custom domain `pi-relay.kirsteins.me` with its DNS record and certificate. There is no `workers.dev` URL.

## Self-hosting

On another Cloudflare account:

1. `pnpm install`
2. `pnpm --filter @pi-gui/relay exec wrangler login` (set `CLOUDFLARE_ACCOUNT_ID` when the login has several accounts)
3. In `apps/relay/wrangler.jsonc`, change the `routes` pattern to a domain in a zone on that account, or set `workers_dev` to `true` and remove `routes`.
4. `pnpm --filter @pi-gui/relay run types`
5. `pnpm relay:deploy`

Then point the desktop's relay URL at the new host.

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
