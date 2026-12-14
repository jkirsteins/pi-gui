## Context

See `proposal.md` for why. The epic's decisions are in `docs/remote-architecture.md` and are binding. Fixed for this change by the user:

- One Cloudflare Worker and one SQLite-backed Durable Object per room, with the WebSocket Hibernation API. Frames are opaque. The code lives in `apps/relay/`, a pnpm workspace member with a `typecheck` script.
- Room ownership must be provable without stored accounts.
- A desktop pairs with exactly one phone (2026-12-14). A room holds at most one desktop and one phone. Pairing a new phone revokes the old one on the desktop (TASK-360.6). The relay does not know about pairing.
- No push route (TASK-360.12 adds it). No App Attest (TASK-360.16 adds it). No CI work. macOS-only development is fine.
- Deploy now, once, with one live smoke run. The deploy command is `wrangler deploy` behind one pnpm script, to `pi-relay.kirsteins.me`. Gate checks use only the local Workers runtime and never deploy. Only the relay Worker, its Durable Object namespace and the custom domain are added to the account.
- The hosted relay is deployed through the Cloudflare MCP tools, not with `wrangler deploy` (user, 2026-12-14). The wrangler login on this Mac has expired and does not refresh. The implementer builds the bundle with `wrangler deploy --dry-run --outdir <dir>`, which needs no login, and uploads exactly that bundle through the Cloudflare API, as the foundation spike was deployed. Later deploys of the hosted relay (TASK-360.12, TASK-360.16) go the same way. `pnpm relay:deploy` (`wrangler deploy`) stays the documented one-command deploy for self-hosters, and its check is the dry run.

The protocol crate of TASK-360.2 (change `remote-protocol-channel`, in progress in parallel) shapes two things here:

- Each binary WebSocket message is exactly one Noise message with no extra header, so a frame is at most 65535 bytes. The relay forwards these bytes unchanged in both directions, so the crate's frames need no change.
- The pairing payload carries the room id as an opaque string of 1 to 64 characters from `A-Z a-z 0-9 - _`. The room id of this design (43 base64url characters) fits, so TASK-360.2 needs no change.

## Goals / Non-Goals

Goals: the scenarios in `specs/relay/spec.md`, and a written protocol that TASK-360.4 (desktop bridge) and TASK-360.7 (phone core) can follow without reading the relay code.

Non-goals:

- No push route, no APNs code. TASK-360.12 adds it to this Worker.
- No phone authentication at the relay. Phones are authenticated end to end by Noise (TASK-360.2). TASK-360.16 adds App Attest on the phone path. The phone id of Decision 3 only tells "same phone" from "another phone"; it proves nothing.
- No per-IP limits, no limit on how many rooms exist, no byte-rate limit. TASK-360.13 load-tests the limits and writes the threat model.
- No change to `spikes/remote-foundation/` (see Decision 11).
- No CI change. The new workspace joins the existing `pnpm typecheck` and `pnpm lint` through their existing rules.

## Pre-design spikes

All spikes ran on 2026-12-14 in `/tmp/rw-spike` and `/tmp/rw-spike2`, outside the worktree. Machine: macOS 27, Apple silicon, Node 26.4.0, pnpm 10.25.0, wrangler 4.173.1 with workerd 1.20261208.1, compatibility date 2026-12-01, TypeScript 5.9.3, Rust 1.95.0. A TypeScript prototype of the Durable Object ran under `wrangler dev` with Node 26 clients (global `WebSocket`). Spikes 1 to 13 used a first prototype with several phones per room. Spikes 14 to 18 used a second prototype with one phone per room, shaped like Decision 8.

| #   | What was tested                       | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Ed25519 in the Worker's WebCrypto     | Holds. `crypto.subtle.importKey("raw", <32 bytes>, { name: "Ed25519" }, false, ["verify"])` and `crypto.subtle.verify("Ed25519", ...)` work in local workerd. A Node `ed25519` key (raw public key from the JWK `x`) signed the challenge text, and the relay accepted it. A flipped signature bit and a key whose hash is not the room id were both closed with 4401.                                                                                                                                                                                          |
| 2   | Rust signatures verify in the Worker  | Holds. `ed25519-dalek` 2.2.0 (`SigningKey::sign`, plain RFC 8032) with `sha2` 0.10.9 and `base64` 0.22.1: a small Rust program derived the room id and signed `pi-relay-auth-v1\n<room>\n<nonce>` for a nonce read from the local relay. The relay replied `ready`.                                                                                                                                                                                                                                                                                             |
| 3   | Auto-response heartbeats and an alarm | Holds. `ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"))` in the constructor answers `ping` without calling `webSocketMessage`. `ctx.getWebSocketAutoResponseTimestamp(ws)` returns the time of the last `ping`. A run with the final values (ping 5 s, timeout 15 s, check 10 s), shaped like the planned test: no message at the phone during 20 s of desktop pings, then `offline` 25.00 s after the desktop's last ping (the computed worst case), and the desktop closed with 4408.                                          |
| 4   | Replacing a desktop                   | Holds, with two traps. A socket the relay closed stays in `ctx.getWebSockets()` during its own `webSocketClose`, so "is a desktop still here?" must skip the socket being handled and sockets that are not open. `send()` to a socket the relay already closed throws, so every send checks `readyState === WebSocket.OPEN`. With both handled, the old desktop got 4409 and the phone got one `online` and no `offline`.                                                                                                                                       |
| 5   | Leave handling runs twice             | The relay runs its leave handling when it closes a socket, and `webSocketClose` runs again when the client answers the close. `serializeAttachment` still works after `close()`, so a `gone` flag in the attachment makes the handling run once.                                                                                                                                                                                                                                                                                                                |
| 6   | Refusing a connection with a code     | `ctx.acceptWebSocket` then `close(4503, ...)` in the same `fetch` reached the Node client only after 10 s. A plain `server.accept()` (no hibernation) then `close(code, reason)` reached it in 10 ms with the code and reason. A refused socket needs no hibernation, so the relay uses `server.accept()` for it. An attachment must exist before any close of a hibernating socket, or `webSocketClose` reads `null`.                                                                                                                                          |
| 7   | Close codes from `webSocketMessage`   | 4401, 4413 and 4429 closes reached the client in under 20 ms with their reasons. The compatibility date 2026-12-01 includes `web_socket_auto_reply_to_close` (default from 2026-04-07, read from the workerd binary), so `webSocketClose` needs no manual `close()` reply.                                                                                                                                                                                                                                                                                      |
| 8   | Rate bucket in the attachment         | 101 frames sent at once with a burst of 100 and a refill of 50 per second: closed with 4429. 150 frames at about 45 per second: still open after 3.3 s.                                                                                                                                                                                                                                                                                                                                                                                                         |
| 9   | What the runtime persists             | With `--persist-to <dir>`, a room's file is `<dir>/v3/do/<worker>-Room/<hex>.sqlite` (plus `-wal` and `-shm`). Its tables are `__miniflare_do_name` (the room id) and `_cf_METADATA`. `<dir>/v3/do/<worker>-Room/metadata.sqlite` has `_cf_ALARM`, with one row per set alarm (`scheduled_time` in nanoseconds, needs `readBigInts: true` in `node:sqlite`). After the session the alarm row was gone. A text marker sent as a frame was in no file of the folder (`grep -rl`).                                                                                 |
| 10  | Types and typecheck                   | `wrangler types` writes `worker-configuration.d.ts` (17014 lines, runtime types of workerd 1.20261208.1 plus `Env`). `tsc --noEmit` with `types: []`, `lib: ["ES2022"]` and that file passed on both prototypes. `wrangler types --check` exits 0 when the file is current, and 1 after a config change. It needs no login and took 0.8 s.                                                                                                                                                                                                                      |
| 11  | Dry run without a login               | `HOME=<empty temp dir> wrangler deploy --dry-run --outdir <temp>` with `routes: [{ "pattern": "pi-relay.kirsteins.me", "custom_domain": true }]`, `workers_dev: false` and `preview_urls: false` exited 0 and listed the `ROOM` binding. `wrangler dev` also runs with that config.                                                                                                                                                                                                                                                                             |
| 12  | `.ts` imports from Node tests         | Node 26.4.0 runs `import { X } from "./limits.ts"` from an `.mjs` file with no flag, so the readme test can read the limits from source.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 13  | pnpm install                          | pnpm 10 prints "Ignored build scripts: esbuild, workerd". workerd still runs (its platform binary comes as an optional dependency). The root already allows esbuild. Nothing needs adding to `onlyBuiltDependencies`.                                                                                                                                                                                                                                                                                                                                           |
| 14  | One phone per room, by phone id       | Holds. Phone A (id X) connected; a phone with id Y was refused with `4403 another phone connected` in 6 ms, A stayed open and the desktop got nothing. A second socket with id X got `online`; the old one got `4409 replaced`; the desktop got one `phone-joined` and no `phone-left`; the desktop's next frame reached only the new socket. After the new socket closed, the desktop got `phone-left`, and phone Y then got in and the desktop got `phone-joined`. Frames passed both ways with no header.                                                    |
| 15  | A silent phone frees the slot         | Holds. Phone A pinged once and then went silent. Phone B was refused with 4403 at once. 16 s later another phone connected: the sweep at connect closed A with `4408 heartbeat timeout`, and the new phone got its presence.                                                                                                                                                                                                                                                                                                                                    |
| 16  | Closing a socket that never sent      | A hibernating socket that the relay closes before the client has sent any message stays CLOSING at the Node client: no close event within 120 s. The relay side is already right at once (the socket is excluded, the new phone gets frames, the old one gets none). A socket that sent one `ping` first got the close in 5 to 7 ms. So every client sends `ping` as soon as its socket opens (Decision 4), and the tests do the same. Whether Cloudflare's edge shows the same delay is not known; the live smoke run replaces a phone socket that has pinged. |
| 17  | At most one desktop waiting for auth  | Holds. Desktop connection P1 read its challenge and pinged. A newer desktop connection P2 opened: P1 was closed with `4401 auth failed` in 7 ms, P2 got its challenge, and the authenticated desktop and the phone were not affected.                                                                                                                                                                                                                                                                                                                           |
| 18  | Where the phone id ends up on disk    | The phone id is in no file under `v3/do/`. It is in the local runtime's trace store (`v3/observability/...`), which logs request URLs. A frame marker was in no file at all. So the storage scenario checks the phone id under `v3/do/` only.                                                                                                                                                                                                                                                                                                                   |

## Decisions

### 1. Package and files

`apps/relay/` is the workspace package `@pi-gui/relay`:

- `package.json`: `"name": "@pi-gui/relay"`, `"private": true`, `"type": "module"`, devDependency `"wrangler": "4.173.1"` (exact). Scripts:
  - `"typecheck": "wrangler types --check && tsc -p tsconfig.json --noEmit"`
  - `"types": "wrangler types"`
  - `"dev": "wrangler dev"`
  - `"test": "node --test test/"`
  - `"deploy": "wrangler deploy"`
- `wrangler.jsonc`: plain JSON (no comments, no trailing commas), so a test can `JSON.parse` it:

  ```json
  {
    "$schema": "node_modules/wrangler/config-schema.json",
    "name": "pi-relay",
    "main": "src/worker.ts",
    "compatibility_date": "2026-12-01",
    "workers_dev": false,
    "preview_urls": false,
    "routes": [{ "pattern": "pi-relay.kirsteins.me", "custom_domain": true }],
    "durable_objects": { "bindings": [{ "name": "ROOM", "class_name": "Room" }] },
    "migrations": [{ "tag": "v1", "new_sqlite_classes": ["Room"] }]
  }
  ```

  No `account_id`, so a self-hoster deploys to their own login.

- `tsconfig.json`: `target` and `module` `ES2022`, `moduleResolution` `bundler`, `strict`, `noUncheckedIndexedAccess`, `noEmit`, `allowImportingTsExtensions`, `lib: ["ES2022"]`, `types: []`, include `src/**/*.ts` and `worker-configuration.d.ts`.
- `worker-configuration.d.ts`: generated by `pnpm --filter @pi-gui/relay run types`, committed. ESLint already ignores `**/*.d.ts`. `.prettierignore` gets `/apps/relay/worker-configuration.d.ts`.
- `src/limits.ts`: only constants, no imports (Decision 6).
- `src/worker.ts`: the Worker and the `Room` Durable Object (Decision 8).
- `scripts/relay-client.mjs`: client helpers shared by the tests and the smoke run (Decision 9).
- `scripts/smoke.mjs`: the smoke client (Decision 10).
- `test/wrangler-dev.mjs`, `test/relay.test.mjs`, `test/deploy.test.mjs`, `test/readme.test.mjs` (Decision 9).
- `README.md` (Decision 12).

Root changes:

- `package.json` script `"relay:deploy": "pnpm --filter @pi-gui/relay run deploy"`.
- `eslint.config.mjs`: add `typedProject(["apps/relay/**/*.{ts,tsx,mts,cts}"], "apps/relay/tsconfig.json")` next to the website entry. The guard test `every discovered workspace has all required typed lint rules` fails without it.
- `pnpm install` updates `pnpm-lock.yaml`.

### 2. Room ownership: an Ed25519 relay key and a signed challenge

- The desktop has a relay key: an Ed25519 key pair, separate from its Noise X25519 key. X25519 cannot sign, and a separate key keeps the relay out of the Noise identity.
- Room id = unpadded base64url of SHA-256 of the 32-byte raw Ed25519 public key. It is always 43 characters. The desktop puts it in the pairing payload.
- After the upgrade, the relay sends the desktop a challenge with a fresh 32-byte random nonce. The desktop answers with its public key and an Ed25519 signature over the UTF-8 bytes of `pi-relay-auth-v1\n<room id>\n<nonce>` (`\n` is one line feed byte, the nonce is the base64url text as sent). The relay checks that the key hashes to the room id from the URL, and that the signature verifies. The fixed prefix keeps this signature from being valid for anything else.
- The relay stores nothing to do this: the nonce lives in the socket's attachment until the desktop answers.
- A room has at most one desktop connection waiting for auth. When a new desktop connection opens, any older desktop connection that has not authenticated yet is closed with 4401 `auth failed`. This bounds a room to three sockets (an authenticated desktop, one desktop waiting for auth, one phone), now that no connection count limit exists. The authenticated desktop stays until a newer one proves the key.

Alternatives considered:

- A signed timestamp in the upgrade request (no round trip, no waiting socket). Rejected: someone who sees one request (for example in logs) can replay it inside the time window, which breaks "only the holder of the key", and it fails on a desktop with a wrong clock.
- A room id from the Noise key with an X25519 Diffie-Hellman proof. Rejected: more code than a signature, and it ties the relay to the Noise key.
- A random room id with a secret. Rejected: the relay would need to store the secret, which is state beyond live sockets.

### 3. Same phone or another phone: a phone id compared with the live socket

The relay must replace the socket of the same phone and refuse another phone (acceptance criterion 5), without stored state and without new crypto.

- The phone makes a phone id once per pairing: 16 random bytes, written as unpadded base64url (22 characters). It keeps the id with its pairing and sends it on every connection, in the URL. A new pairing (after a reinstall or on a new phone) makes a new id.
- The phone socket's attachment holds its id. At a phone connection, the relay first runs the heartbeat sweep (Decision 5), then looks at the one phone socket that is open now:
  - none: accept;
  - same id: accept the new socket, then close the old one with 4409 `replaced`;
  - another id: refuse the new socket with 4403 `another phone connected` (plain `server.accept()` and `close()`, spike 6).
- The id lives only in that socket's attachment. When the socket is gone, the relay remembers nothing, and the next phone with any id gets in.
- The id is not a credential. It only stops a stranger who does not know it from pushing the paired phone off its socket. The paired phone's Noise session (TASK-360.2) is what proves the phone. A stranger who takes the empty slot first gets nothing through Noise. Until it leaves, or goes silent for 15 seconds, it blocks the paired phone. TASK-360.16 closes this with App Attest.

Alternatives considered:

- The newest phone socket always replaces the old one. Rejected: acceptance criterion 5 asks to refuse a second phone, and anyone who knows the room id could push the paired phone off at will. Also, two phones that both hold the room id (for example a revoked old phone and the new one) would take turns pushing each other off each time one comes to the foreground. That is not acceptable. With phone ids, two different phones never replace each other: only a socket with the same id replaces its own older socket (for example after a network switch).
- A hash of the phone's Noise static key as the id. Rejected: it ties the relay to the Noise identity, and the relay never sees that key (Noise IK encrypts it), so it gains nothing over a random id.
- The desktop tells the relay which phone is allowed. Rejected: the relay would have to hold that while the desktop is away, which is state beyond live sockets, and the phone could not learn "desktop offline" while the desktop is away.

TASK-360.16 can add App Attest on the phone path, for example with a `/v2/` phone URL that gets a relay challenge first, as the desktop does, and with the attested key id as the phone id. Nothing in this design blocks that.

### 4. Wire protocol (version 1)

This is the protocol that TASK-360.4 and TASK-360.7 implement. The readme repeats it.

URLs: `wss://<host>/v1/rooms/<room id>/desktop` and `wss://<host>/v1/rooms/<room id>/phone/<phone id>`. The room id must match `^[A-Za-z0-9_-]{43}$`, the phone id `^[A-Za-z0-9_-]{22}$`. Any other path gets HTTP 404. A request without `Upgrade: websocket` gets HTTP 426.

Frame kinds:

- **Binary frames are data.** The relay forwards them unchanged between the room's desktop and its phone, in both directions, with no header. Each one is one Noise message of TASK-360.2. The relay never reads them.
- **Text frames are control.** The relay sends JSON objects with a `type` field. Clients send only `ping` and, from a desktop, one `auth` message. The relay ignores any other text from a client (it still counts toward the rate limit), except that a desktop's first message must be `auth`.
- **Heartbeat.** Every client sends the text `ping` as soon as its socket opens, and then every 5 seconds. The runtime answers with the text `pong`. Clients ignore `pong`. The first `ping` matters: a socket that the relay closes before the client sent anything may not see the close code (spike 16).

Desktop connection:

1. Relay -> desktop: `{"type":"challenge","nonce":"<43 base64url characters>"}`.
2. Desktop -> relay: `{"type":"auth","key":"<base64url of the 32-byte public key>","signature":"<base64url of the 64-byte signature>"}`. This must be its first message (a `ping` before it is fine). Anything else, a wrong key, a bad signature or bad JSON closes the socket with 4401 `auth failed`.
3. Relay -> desktop: `{"type":"ready","phone":true}` or `{"type":"ready","phone":false}`: whether a phone is connected now. The desktop waits for `ready` before it sends data.
4. Relay -> desktop: `{"type":"phone-joined"}` each time a phone socket joins, also when it replaces the same phone's old socket. `{"type":"phone-left"}` when the phone leaves and no new socket replaced it.
5. On `ready` with `phone: true`, on each `phone-joined` and on each `phone-left`, the desktop drops its Noise session with the phone. The phone's next frame is the first message of a new handshake.
6. Data frames to and from the phone are plain binary. A desktop frame while no phone is connected is dropped.

Phone connection:

1. Relay -> phone, as its first message: `{"type":"presence","desktop":"online"}` or `{"type":"presence","desktop":"offline"}`.
2. Relay -> phone, `{"type":"presence","desktop":"online"}` each time a desktop authenticates, including a replacement. The phone starts a new Noise handshake after each `online`, because the desktop on the other end may be a new process.
3. Relay -> phone, `{"type":"presence","desktop":"offline"}` when the authenticated desktop leaves and no other authenticated desktop is in the room.
4. Phone -> relay: binary data. The relay forwards it to the authenticated desktop, or drops it when there is none.
5. Close codes on the phone side:
   - 4409 `replaced`: its own newer socket took over. Final: the phone does not reconnect.
   - 4403 `another phone connected`: another phone holds the room. Final for automatic retries: the phone shows it and tries again only when the app comes to the foreground. So two phones never loop.
   - 4408 `heartbeat timeout`: the phone missed its pings, usually a network problem. The phone reconnects with backoff, as after any network loss.
   - 4413 `frame too large` and 4429 `rate limited`: a bug in the client. The phone reconnects with backoff.
6. A phone that was refused with 4403 because a dead socket of another pairing still held the room gets in on its next try after that socket has been silent for 15 seconds (spike 15).

### 5. Presence and heartbeats

Values (in `src/limits.ts`): clients ping every 5 s (`PING_INTERVAL_MS`), a client is stale after 15 s without a ping (`HEARTBEAT_TIMEOUT_MS`), and the relay checks every 10 s (`HEARTBEAT_CHECK_MS`).

- A client is stale when `now - max(lastPing, connectedAt) > HEARTBEAT_TIMEOUT_MS`. `lastPing` is `ctx.getWebSocketAutoResponseTimestamp(ws)`. `connectedAt` is in the attachment. Data frames do not count as heartbeats, so there is one rule.
- `sweep()` closes every stale client with 4408 `heartbeat timeout`. It runs at the start of every new connection (so a phone that joins sees a correct presence, and a dead phone socket frees the slot, spike 15) and in `alarm()`.
- The alarm runs only while an authenticated desktop and a phone are connected. After any join, leave or authentication, `updateAlarm()` sets the alarm to `now + HEARTBEAT_CHECK_MS` if there is none and the pair exists, and deletes it otherwise. `alarm()` runs `sweep()` and then `updateAlarm()`. A desktop alone in its room, or a phone alone, costs no alarm. Hibernation stays possible for them.
- Worst case: the desktop's last ping is at t; it becomes stale at t + 15 s; the next check is at most 10 s later. So the phone learns of it within 25 s, inside the 30 s of the acceptance criterion. It cannot happen before t + 15 s.
- The test uses the shipped values and real time (about 45 s), so it proves the literal 30 seconds. Its bounds are wide (at least 14 s, at most 30 s after the last ping, against the expected 15 to 25 s), so timer jitter does not make it flaky.

### 6. Limits and close codes

`src/limits.ts` exports exactly these, and nothing else:

```ts
export const MAX_FRAME_BYTES = 65535;
export const RATE_BURST = 100;
export const RATE_PER_SECOND = 50;
export const PING_INTERVAL_MS = 5000;
export const HEARTBEAT_TIMEOUT_MS = 15000;
export const HEARTBEAT_CHECK_MS = 10000;

export const CLOSE = {
  authFailed: { code: 4401, reason: "auth failed" },
  anotherPhone: { code: 4403, reason: "another phone connected" },
  heartbeatTimeout: { code: 4408, reason: "heartbeat timeout" },
  replaced: { code: 4409, reason: "replaced" },
  frameTooLarge: { code: 4413, reason: "frame too large" },
  rateLimited: { code: 4429, reason: "rate limited" },
} as const;
```

- Frame size: a frame is too large when its size is over `MAX_FRAME_BYTES`, in both directions. Text size is its UTF-8 byte length. 65535 is the largest Noise message, so every valid frame of TASK-360.2 fits.
- One phone per room: Decision 3. One authenticated desktop and at most one desktop waiting for auth: Decision 2. There is no other connection count.
- Rate: a token bucket per socket in its attachment: `RATE_BURST` tokens, refilled at `RATE_PER_SECOND`. Each message that reaches `webSocketMessage` costs one token. Pings do not reach it and are free. A message with no token left closes the socket with 4429. The desktop remote API (TASK-360.5) must batch streaming updates so that it stays under 50 messages per second.
- The codes are in the 4000 range for applications. Their last three digits echo the matching HTTP status (401, 403, 408, 409, 413, 429), which makes them easy to remember.

### 7. No stored data

- The `Room` class has no instance fields and writes no storage: no `ctx.storage.put`, no SQL table. The only storage calls are for the alarm (`setAlarm`, `getAlarm`, `deleteAlarm`).
- Per-socket state, including the phone id, lives in the attachment (`serializeAttachment`) and in tags, which the runtime keeps with the live socket and drops with it.
- The Worker logs nothing. It has no `console.log` at all.
- The class stays a SQLite-backed class (`new_sqlite_classes`), because the Workers Free plan only offers SQLite-backed Durable Objects, and TASK-360.16 may need storage for an attested phone.

### 8. Shape of `src/worker.ts`

Types:

```ts
interface Client {
  role: "desktop" | "phone";
  room: string; // room id from the URL
  phone: string; // phone id from the URL, "" for a desktop
  nonce: string; // challenge nonce, "" once authenticated and for a phone
  authed: boolean; // desktop passed the challenge; always false for a phone
  connectedAt: number; // ms
  tokens: number;
  tokensAt: number; // ms of the last refill
  gone: boolean; // leave handling already ran
}
```

Tags: a desktop is accepted with `["desktop"]`, a phone with `["phone"]`.

Worker `fetch`: match `^/v1/rooms/([A-Za-z0-9_-]{43})/(desktop|phone/[A-Za-z0-9_-]{22})$` (else 404), require `Upgrade: websocket` (else 426), then `env.ROOM.get(env.ROOM.idFromName(room)).fetch(request)`.

`Room` methods:

- `constructor`: `ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"))`.
- `clients(tag?, except?)`: `ctx.getWebSockets(tag)` without `except`, without sockets whose `readyState` is not `WebSocket.OPEN`, and without attachments that are missing or have `gone`.
- `desktop(except?)`: the first of `clients("desktop", except)` whose attachment has `authed`.
- `phone(except?)`: the first of `clients("phone", except)`.
- `send(ws, data)`: sends only when `ws` exists and is open. Every send goes through it.
- `fetch(request)`: read room, role and phone id from the path. `await sweep()`. For a phone, if `phone()` exists and its id differs, make a `WebSocketPair`, `server.accept()`, `server.close(4403, "another phone connected")` and return the 101 response. Otherwise `ctx.acceptWebSocket(server, [role])`, then `serializeAttachment` at once with `tokens: RATE_BURST`. A desktop: `closeClient` every other desktop in `clients("desktop", server)` that is not `authed`, with `CLOSE.authFailed`; then send the challenge. A phone: `closeClient(phone(server), CLOSE.replaced)` if there is one; send `phone-joined` to `desktop()`; send the presence to the new phone; `await updateAlarm()`.
- `webSocketMessage(ws, message)`: read the attachment; return if missing or `gone`. Check the size, then the rate (and save the attachment). A desktop that is not authenticated goes to `authenticate`. Text is then ignored. A phone's frame goes to `desktop()`. An authenticated desktop's frame goes to `phone()`.
- `authenticate(ws, client, message)`: the steps of Decision 2 with WebCrypto (`crypto.subtle.digest("SHA-256", key)`, `importKey("raw", key, { name: "Ed25519" }, false, ["verify"])`, `verify("Ed25519", ...)`). On any failure (including an exception) `closeClient(ws, CLOSE.authFailed)`. On success: `old = desktop(ws)`; save the attachment (read it again first) with `authed: true` and `nonce: ""`; if `old`, `closeClient(old, CLOSE.replaced)`; send `ready` with `phone: phone() !== undefined`; send `online` to `phone()`; `await updateAlarm()`. Marking the new desktop first means the old one's leave handling finds it and sends no `offline` (spike 4).
- `closeClient(ws, { code, reason })`: `ws.close(code, reason)`, then `await left(ws)`.
- `left(ws)`: read the attachment; return if missing or `gone`; save it with `gone: true` (spike 5). If it was an authenticated desktop and `desktop(ws)` is empty, send `offline` to `phone()`. If it was a phone and `phone(ws)` is empty, send `phone-left` to `desktop()`. Then `await updateAlarm()`. On a phone replacement the new socket is accepted before the old one is closed, so `phone(ws)` finds it and no `phone-left` is sent.
- `webSocketClose(ws)` and `webSocketError(ws)`: `await left(ws)`.
- `sweep()`, `updateAlarm()` and `alarm()`: as in Decision 5.

Base64url helpers (encode bytes, decode text) are small local functions in the same file. No dependency is added.

### 9. Test harness: `wrangler dev` and `node:test`

- The tests run the Worker in the real Workers runtime (workerd) through `wrangler dev`, as the foundation spike did. The spike proved this locally with no login. The tests are black-box: real WebSockets, real close codes, real time for the heartbeat. They use the existing `plugins/lifecycle/bin/check.mjs`, which fails when a named test does not exist.
- `@cloudflare/vitest-pool-workers` was not chosen. It would add vitest and a second runner to the lockfile. `check.mjs` would not work with it, so a new wrapper would be needed. And it gives no stronger proof for a black-box relay. Its only gain, triggering an alarm on demand, is not needed: the heartbeat test runs with real time in about 45 s.
- `test/wrangler-dev.mjs` exports `startRelay()`. It is the `startRelay` of `spikes/remote-foundation/relay/test/relay.test.mjs` without the `vars` option, with the wrangler binary at `apps/relay/node_modules/.bin/wrangler`, `cwd` `apps/relay`, and `WRANGLER_SEND_METRICS=false`. It returns `{ url, persistDir, stop }`. `url` is `ws://127.0.0.1:<port>`. `stop()` stops the process group and deletes the temporary folder. `stop({ keep: true })` stops the process but keeps the folder and returns its path; the caller deletes it.
- `scripts/relay-client.mjs` exports:
  - `relayKey()`: a new Node `ed25519` key pair, returned as `{ publicKey, privateKey, room }`. `publicKey` is the 32 raw bytes (from the JWK `x`). `room` is the base64url SHA-256 of them.
  - `phoneId()`: `randomBytes(16).toString("base64url")`.
  - `connect(url, name)`: opens a `WebSocket` with `binaryType = "arraybuffer"`, and sends `ping` as soon as it opens (Decision 4). Returns `{ socket, ready, closed, next(ms), nextJson(ms), nextBinary(ms), received, send(data), close() }`. `closed` resolves to `{ code, reason }`. `next` returns the next message other than `pong`. `nextJson` parses a text message and fails on binary. `nextBinary` returns a `Uint8Array` and fails on text. `received` is the array of messages not yet taken (without `pong`). Each `next*` fails after `ms` (default 5000) with an error that names the client, and a `next*` that timed out takes no later message.
  - `connectDesktop(baseUrl, key, { room = key.room, nonce } = {})`: connects to `/v1/rooms/<room>/desktop`, reads the challenge, signs `pi-relay-auth-v1\n<room>\n<nonce ?? challenge nonce>` with `crypto.sign(null, ...)`, sends `auth`, and returns the client. It does not wait for `ready`.
  - `connectPhone(baseUrl, room, id)`: connects to `/v1/rooms/<room>/phone/<id>` and waits until the socket is open. It does not read the presence message.
  - `startPings(client, ms = 5000)`: sends `ping` every `ms`; returns a stop function.
- Test names and files are the `Verified by` lines in the spec. Each test starts its own relay, uses fresh relay keys and phone ids (so fresh rooms) and stops the relay in `finally`. "At once" means within 1 second. "Gets no message" means: wait 500 ms after the last send, then `received` holds nothing unexpected.
- The storage test stops the relay with `{ keep: true }` and then reads the folder: it scans every file under it for the 32 marker bytes, and every file under `v3/do/` for the phone id (`Buffer.indexOf`), opens every `*.sqlite` file under `v3/do/` with `node:sqlite` (`readOnly: true`, `readBigInts: true`), lists tables from `sqlite_master`, and counts rows in `_cf_ALARM` of `metadata.sqlite`.

### 10. Deploy and the live smoke run

- `pnpm relay:deploy` runs `wrangler deploy` in `apps/relay`. Wrangler creates the Worker `pi-relay`, the Durable Object namespace for `Room` (migration `v1`) and the custom domain `pi-relay.kirsteins.me`, with its DNS record and certificate.
- `scripts/smoke.mjs <base-url> [--idle <seconds>]` (default idle 0) uses `relay-client.mjs`:
  1. A new relay key. The desktop connects and waits for `ready` with `phone: false`. Prints `desktop ready`.
  2. The desktop pings every 5 s and idles for `--idle` seconds with no phone, so the room has no alarm and may hibernate. Prints `idle <n> s`.
  3. A phone with a new phone id connects and must get `online` (this proves the desktop's `authed` attachment and its ping time survived hibernation; a lost ping time would make the desktop stale). The desktop must get `phone-joined`. Prints `phone got online`.
  4. The phone sends 3 bytes; the desktop must get them unchanged. The desktop sends 3 other bytes; the phone must get them unchanged. Prints `phone -> desktop ok` and `desktop -> phone ok`.
  5. A second socket with the same phone id connects. The first must be closed with 4409 `replaced` within 5 s, the second must get `online`, and the desktop must get `phone-joined`. Prints `phone replaced`.
  6. The desktop closes; the phone must get `offline`. Prints `phone got offline`.
  7. Prints `RELAY_SMOKE_OK` and exits 0. Any failure prints `RELAY_SMOKE_FAILED <message>` and exits 1.
- The deploy test runs the smoke client against the local relay with `--idle 0`.
- The one live run, by the implementer, through the Cloudflare MCP tools. `mcp__cloudflare__search` finds endpoints; `mcp__cloudflare__execute` calls them with `cloudflare.request()`. Do these steps in order. Stop and ask the lead at any refusal, permission error or surprise. Never delete, overwrite or change anything that already exists.
  1. **Build.** In `apps/relay`, run `node_modules/.bin/wrangler deploy --dry-run --outdir /tmp/pi-relay-bundle`. The output folder is outside the worktree. It holds `worker.js` (one ES module that imports only `cloudflare:workers`), `worker.js.map` and a `README.md`. Only `worker.js` is uploaded. Write down its SHA-256 (`shasum -a 256 /tmp/pi-relay-bundle/worker.js`).
  2. **Find the account and zone.** `GET /zones?name=kirsteins.me` gives the zone id and its `account.id`. Use that account for every later call.
  3. **Check that nothing exists yet.** Every one of these must hold, or stop and ask:
     - `GET /accounts/{account_id}/workers/scripts` lists no Worker named `pi-relay`.
     - `GET /zones/{zone_id}/dns_records?name.exact=pi-relay.kirsteins.me` returns no record.
     - `GET /accounts/{account_id}/workers/domains?hostname=pi-relay.kirsteins.me` returns no domain.
  4. **Record the before state.** Save the names from `GET /accounts/{account_id}/workers/scripts` and `GET /accounts/{account_id}/workers/durable_objects/namespaces`.
  5. **Upload.** `PUT /accounts/{account_id}/workers/scripts/pi-relay` with a `multipart/form-data` body of two parts:
     - part `metadata` (JSON): `{"main_module": "worker.js", "compatibility_date": "2026-12-01", "bindings": [{"type": "durable_object_namespace", "name": "ROOM", "class_name": "Room"}], "migrations": {"new_tag": "v1", "new_sqlite_classes": ["Room"]}}`;
     - part `worker.js`, file name `worker.js`, content type `application/javascript+module`, with the exact text of `/tmp/pi-relay-bundle/worker.js`.
       These values are the ones in `wrangler.jsonc`. The response must have `success: true`.
  6. **No workers.dev URL.** `POST /accounts/{account_id}/workers/scripts/pi-relay/subdomain` with `{"enabled": false, "previews_enabled": false}`, as `workers_dev: false` and `preview_urls: false` in `wrangler.jsonc`. Then `GET` the same path must show `enabled: false`.
  7. **Attach the custom domain.** `PUT /accounts/{account_id}/workers/domains` with `{"hostname": "pi-relay.kirsteins.me", "service": "pi-relay", "zone_id": "<zone id>"}`. Cloudflare creates the DNS record and the certificate for this hostname itself. Do not create a DNS record by hand.
  8. **Record the after state.** Read the same two lists as in step 4. Only `pi-relay` and its Durable Object namespace may be new. Check `GET /accounts/{account_id}/workers/domains?hostname=pi-relay.kirsteins.me` shows the domain with service `pi-relay`.
  9. **Wait for the domain.** Call `https://pi-relay.kirsteins.me/` with `curl -s -o /dev/null -w '%{http_code}'` every 15 s, for at most 10 minutes, until it answers 404 (the Worker's answer for an unknown path). If it never does, stop and ask.
  10. **Smoke run.** `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20`. The 20 s idle is longer than the roughly 10 s after which an idle Durable Object may hibernate.
- The readme's `## Deployed run` gets: the date; that the relay was deployed through the Cloudflare API (MCP tools) with the bundle built by `wrangler deploy --dry-run`, and the SHA-256 of that `worker.js`; the build command; the API steps in short (upload with the `ROOM` binding and migration `v1`, workers.dev off, custom domain attached); that only `pi-relay` and its Durable Object namespace were added; the smoke command; and its output. No account id, zone id or token goes into the readme.

### 11. The relay spike stays

`spikes/remote-foundation/relay/` stays unchanged. Reasons:

- Its push route (proof (d)) is still the only proof of APNs from a Worker. TASK-360.12 ports it to this Worker and can delete the spike then.
- Its Noise test (proof (e)) uses the spike's `?role=a|b` protocol. The new relay needs auth and phone ids, so moving that test means rewriting a spike, which is not this task.
- Deleting it means REMOVED deltas for three `remote-foundation` scenarios, edits to the Cargo workspace and a rewrite of parts of `docs/remote-architecture.md`. TASK-360.2 is changing the same doc and Cargo files right now, so that would also bring merge conflicts.

### 12. Docs

- `apps/relay/README.md` sections, in this order:
  - `## Protocol`: Decisions 3 and 4, plus the client duties: ping at open and every 5 s, ignore `pong`, the desktop waits for `ready` and drops its Noise session on `phone-joined` and `phone-left`, the phone keeps its phone id with its pairing and starts a new handshake after each `online`, and the phone-side close codes of the protocol (4409 and 4403 are final for automatic retries). One line notes that a phone holds the room while its app is connected, so the old phone's app must be closed or revoked before a new phone can pair.
  - `## Limits`: a table with a header row `| Name | Value | Meaning |` and one row per number in `src/limits.ts`, written as ``| `MAX_FRAME_BYTES` | 65535 | ... |``.
  - `## Close codes`: a table `| Code | Reason | When |` with one row per entry of `CLOSE`, written as ``| 4401 | `auth failed` | ... |``.
  - `## Develop and test`: `pnpm install`, `pnpm --filter @pi-gui/relay run dev`, `pnpm --filter @pi-gui/relay test`, the `check.mjs` command, `pnpm --filter @pi-gui/relay run types` after a config change.
  - `## Deploy`: `pnpm relay:deploy`, what it creates.
  - `## Self-hosting`: on another Cloudflare account: `pnpm install`, `pnpm --filter @pi-gui/relay exec wrangler login`, change the `routes` pattern in `wrangler.jsonc` to a domain in a zone on that account (or set `workers_dev` to `true` and remove `routes`), run `pnpm --filter @pi-gui/relay run types`, then `pnpm relay:deploy`. Set `CLOUDFLARE_ACCOUNT_ID` when the login has several accounts. Point the desktop's relay URL (TASK-360.6) at the new host.
  - `## Deployed run`: Decision 10.
- `docs/remote-architecture.md`: in `## Repository layout`, change the sentence under the table so it names `apps/relay/` as existing too. In `## How to check`, add the row ``| `node plugins/lifecycle/bin/check.mjs apps/relay/test/relay.test.mjs "<test name>"` | The relay (TASK-360.3) on `wrangler dev` | about 1 min for all |``. Add a section `## Relay` with one sentence that links to `[apps/relay/README.md](../apps/relay/README.md)` for the protocol, limits, deploy and self-hosting. Touch nothing else in the doc.

## Risks / Trade-offs

- [Anyone who knows a room id can take the empty phone slot with a pinging socket, and keep the paired phone out until it leaves] -> The room id is only in the QR code and on the paired phone. A revoked phone still knows it. Noise refuses such a phone, so it gets no data. TASK-360.16 adds App Attest on the phone path; TASK-360.13 writes the threat model. Changing the relay key gives a new room.
- [An old phone whose app is still connected blocks pairing a new phone] -> iOS suspends the app's sockets soon after it leaves the foreground, and the phone core (TASK-360.7) closes its socket when the desktop refuses its handshake. The readme says so; TASK-360.6 can show a hint.
- [Anyone who knows a room id can open desktop connections that push a waiting desktop off before it authenticates] -> It needs a new connection for every round trip of the real desktop, and the authenticated desktop is never affected. TASK-360.13 load-tests it.
- [The phone id is in the URL, so request logs can show it] -> The Worker logs nothing, and `wrangler.jsonc` enables no observability. The id is not a credential (Decision 3).
- [Rooms are unlimited: any 43-character id creates a Durable Object] -> An empty room stores nothing and costs one request. TASK-360.13 load-tests the limits on the plan in use.
- [The alarm wakes a room every 10 s while the phone and the desktop are connected, so such a room does not hibernate] -> It is needed: no other event can detect a desktop that went silent. The phone is connected only while the app is open. Cost on the plan in use is TASK-360.13's load test.
- [50 messages per second may be too few for live streaming] -> The value is in one file. TASK-360.5 batches updates. TASK-360.13 revisits it.
- [Hibernation, the ping timestamp after hibernation, and the close code of a replaced socket on Cloudflare's edge are proven only by the one live smoke run] -> The local runtime does not show hibernation. The smoke run's 20 s idle and its phone replacement cover them once.
- [The storage test reads internal runtime tables (`_cf_ALARM`)] -> wrangler is pinned exactly, so the layout cannot change under the test without a version bump.
- [The deploy may meet an existing Worker, DNS record or custom domain for `pi-relay`, or the MCP connection may lack write permission] -> The implementer checks first and stops and asks (Decision 10, steps 3 and 5). The deploy does not depend on the expired wrangler login.
- [The hosted relay is deployed through the API, not with `pnpm relay:deploy`, so the bundle and its metadata are set by hand once] -> The bundle is the exact output of `wrangler deploy --dry-run`, and the metadata copies `wrangler.jsonc`. The smoke run proves the result. The dry run in the deploy scenario keeps `pnpm relay:deploy` building for self-hosters.

## Review bar

What the checks prove, on the local Workers runtime with real WebSockets:

- Frames pass unchanged, with no header, between a room's desktop and its phone in both directions, and never to another room. The desktop learns when a phone joins and leaves.
- Only a desktop that signs the relay's challenge with the key that hashes to the room id becomes the desktop. Wrong key, wrong nonce and non-auth first messages are closed with 4401, and so is a waiting desktop when a newer one opens. A second desktop with the same key replaces the first with 4409, with no `offline` in between.
- A room holds one phone: the same phone id replaces its old socket with 4409, another id is refused with 4403 while the phone is connected, and gets in once it has left.
- The phone gets the right presence: at connect, on desktop close, on desktop return, and within 30 s (at least 14 s) of a desktop's last heartbeat, with the shipped values.
- Each limit refuses with its own code and reason, and a frame at the size limit still passes.
- No frame bytes, no phone id and no user tables reach the Durable Object's storage, and no alarm is left after a session.
- The deploy command, the wrangler config (custom domain, no `workers.dev`) and a dry-run build without a login are right, and the smoke client works against the local relay.
- The readme states every limit and close code with the values the code uses, has the protocol and self-hosting sections, and records the live run. `docs/remote-architecture.md` links to it.

What they leave out (accepted risks):

- The real deploy, the custom domain, TLS and hibernation on Cloudflare. The live smoke run covers them once; the doc check proves only that its result was written down.
- That the readme's protocol text matches the code word for word. The checks read headings, table rows and key terms only.
- Behaviour under load, many rooms, or many messages over a long time (TASK-360.13).
- Billing and plan limits on Cloudflare.
- The phone's heartbeat timeout and a silent phone freeing the slot have no scenario. They use the same sweep as the desktop's timeout (spike 15).
- Text frames from clients that are ignored, 404 and 426 answers, and frames while the other side is missing: implemented as described, with no scenario.
- The Rust side of the auth exchange. Spike 2 proved `ed25519-dalek` signatures verify; TASK-360.4 tests its own client.

## Size

The change has 12 scenarios, one per behaviour of the eight acceptance criteria of TASK-360.3. It stays one change: all scenarios test one Worker file of a few hundred lines through one test harness, and no slice would ship something usable alone (a relay without auth, presence or limits cannot be deployed for shared use).
