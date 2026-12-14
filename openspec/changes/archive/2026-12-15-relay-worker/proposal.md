## Why

The pi-gui desktop and the iOS companion app (epic TASK-360) cannot accept incoming connections, and they are rarely on one network. A tiny relay that both dial out to gives reach from anywhere and a reliable desktop online/offline signal, without a database or user accounts. Every App Store user shares the hosted relay, so it needs abuse limits. Users may self-host, so it must deploy to any Cloudflare account. This is backlog task TASK-360.3.

The user decided on 2026-12-14 that a desktop pairs with exactly one phone. So a room holds one desktop and one phone.

## What Changes

- Add `apps/relay/`, a pnpm workspace member: one Cloudflare Worker with one SQLite-backed Durable Object per room, using the WebSocket Hibernation API.
- A room belongs to one desktop relay key (Ed25519). The room id is the unpadded base64url SHA-256 of that public key. The desktop proves it holds the key by signing a challenge from the relay. A new desktop that proves the same key replaces the old one.
- A room holds one phone. The phone connects with a random phone id that it keeps for its pairing. A reconnect with the same id replaces the old phone socket. A connection with another id is refused while the phone is connected. The relay compares ids only with the live phone socket.
- Data frames are plain binary in both directions, one Noise message per WebSocket message, with no header. Relay control messages are JSON text. Heartbeats are the text `ping`, answered with `pong` by the runtime without waking the Durable Object.
- The desktop gets `phone-joined` and `phone-left`, so it knows when to expect a new Noise handshake. The phone gets `desktop online` and `desktop offline`: at connect, when the desktop authenticates, when its socket closes, and within 30 seconds when it stops sending heartbeats. An alarm checks heartbeats, and it runs only while a desktop and a phone are both connected.
- Limits with distinct close codes: frame size, message rate per client, and a second phone. Also distinct close codes for "auth failed", "replaced" and "heartbeat timeout".
- The relay stores nothing. Per-socket state lives in the socket attachment only.
- One command, `pnpm relay:deploy`, runs `wrangler deploy` to the custom domain `pi-relay.kirsteins.me`. The implementer deploys once and records a live smoke run.
- `apps/relay/README.md` documents the protocol for the desktop and phone subtasks, the limits, local checks, deploying and self-hosting.

## Capabilities

### New Capabilities

- `relay`: the relay Worker that forwards opaque frames between a room's desktop and its one phone, proves desktop room ownership, keeps one phone per room, reports desktop presence, enforces abuse limits, keeps no data, and deploys with one command.

### Modified Capabilities

None. The relay spike in `spikes/remote-foundation/relay/` and its `remote-foundation` scenarios stay unchanged.

## Impact

- New: `apps/relay/` (`package.json`, `wrangler.jsonc`, `tsconfig.json`, the generated `worker-configuration.d.ts`, `src/limits.ts`, `src/worker.ts`, `scripts/relay-client.mjs`, `scripts/smoke.mjs`, `test/wrangler-dev.mjs`, `test/relay.test.mjs`, `test/deploy.test.mjs`, `test/readme.test.mjs`, `README.md`).
- Changed: root `package.json` (script `relay:deploy`), `pnpm-lock.yaml` (wrangler 4.173.1 for the new workspace), `eslint.config.mjs` (one typed project), `.prettierignore` (the generated types file), `docs/remote-architecture.md` (layout note, check row and a link to the relay README).
- Cloud, once, by the implementer: a Worker `pi-relay`, its Durable Object namespace and the custom domain `pi-relay.kirsteins.me` on the publisher's Cloudflare account. Nothing else in the account or the zone changes.
- Later subtasks build on the protocol: TASK-360.4 (desktop bridge: relay key, challenge signing, heartbeats, a new Noise session on each `phone-joined`), TASK-360.7 (phone core: phone id, presence, heartbeats), TASK-360.12 (adds push to this Worker), TASK-360.16 (App Attest on the phone path), TASK-360.13 (threat model and load test of these limits).
