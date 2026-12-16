## Context

TASK-360.3 built the relay (`apps/relay`). A room holds one desktop and one phone. While a phone socket is open, the relay refuses a phone with another id with 4403. TASK-360.4 and TASK-360.6 built the desktop bridge (`crates/pi-remote-node`, a Rust state machine in an Electron utility process) and the Settings flows. TASK-360.7 built the phone core (`crates/pi-remote-core`). Today:

- The phone core asks the shell for 16 random bytes and uses them as its relay phone id (`Event::PhoneId` in `app.rs`).
- The desktop cannot tell the relay anything after `auth`. The relay ignores other desktop text.
- On Revoke, the bridge refuses the phone's key and reconnects, so the phone's next handshake is refused (TASK-360.6, Decision 5). The relay keeps the phone's socket, and the room's phone slot, until the phone closes it.

The user decided the design on 2026-12-15 (TASK-360.17 notes). This change makes no other product decision.

## Goals / Non-Goals

**Goals:** the 6 acceptance criteria of TASK-360.17, and the phone core sending the device name at pairing (moved here from TASK-360.6). Criterion #1 is read as reworded by the user on 2026-12-15 (Decision 7a): "While that pairing code's one-time secret is valid and unused (at most 5 minutes), only the phone whose relay id is derived from that secret is admitted, and it replaces a connected phone; any other phone id is still refused." The original text said "while the desktop's pairing QR code is open".

**Non-Goals:** App Attest (TASK-360.16), TestFlight (TASK-360.10), several phones per room, any change to the end-to-end encryption, and any change to the Settings screens beyond the new status text.

## Decisions

### 1. One function computes the phone relay id (`crates/pi-remote-protocol`)

- Add `sha2 = "0.11"` to `crates/pi-remote-protocol/Cargo.toml`. `Cargo.lock` already has `sha2 0.11.3` through `pi-remote-node`.
- In `src/keys.rs`, add:

  ```rust
  impl PairingSecret {
      /// The phone's relay id for this secret: the first 16 bytes of
      /// SHA-256("pi-remote-phone-id-v1\n" || secret), unpadded base64url.
      pub fn phone_id(&self) -> String
  }
  ```

- Known values: 16 zero bytes give `Xj-dVpB38kdTk-ZZq02eNw`. 16 bytes of value 5 give `WH2zbxNIaypRgFiPHCdroA`. 16 bytes of value 6 give `Jf3CPoTYBrOgApw5lrXhXQ`. Node's `crypto` and the Rust code gave the same values (spike 4).
- In `src/handshake.rs`, `Accepted` gets `pub phone_id: Option<String>`. `respond()` sets it to `Some(secret.phone_id())` when `take_pairing` accepts the secret, and to `None` otherwise.
- In `README.md` (line 18), the phone id is no longer random: write the derivation and say it is the same for every connection of that pairing. Add one sentence to "What the relay can see": the relay sees the phone id, which is a hash of the pairing secret, and learns nothing about the secret from it.

The phone core, the bridge and the Rust test phone all call `PairingSecret::phone_id`. There is no second implementation in TypeScript.

### 2. Relay: admit, drop and the version (`apps/relay/src/worker.ts`, `limits.ts`)

In `limits.ts`:

- `export const ADMIT_MAX_MS = 300000;`
- `export function admitExpiry(now: number, ms: number): number`: returns 0 when `ms` is not finite or is 0 or less, else `now + Math.min(ms, ADMIT_MAX_MS)`. It is pure, so a Node test checks the cap with no 5-minute wait. Node imports `limits.ts` directly, as `readme.test.mjs` already does (spike 6). The readme test's limits loop checks only numbers, so the function needs no table row.
- `CLOSE.dropped = { code: 4410, reason: "dropped" }`.

In `worker.ts`:

- `Client` gets `admit: string` (empty for none) and `admitUntil: number` (0 for none). New sockets start with `""` and `0`. They live only in the socket attachment (`serializeAttachment`). Never call `ctx.storage` for them.
- In `webSocketMessage`, after the auth branch, a text message from an authenticated desktop goes to a new `control(ws, client, text)`. A phone's text stays ignored. `control` parses JSON and ignores anything malformed. The phone id must match `/^[A-Za-z0-9_-]{22}$/`.
  - `{"type":"admit","phone":id,"ms":n}` with `typeof n === "number"` and `Number.isFinite(n)`: let `until = admitExpiry(Date.now(), n)`, and serialize `{ ...client, admit: until > 0 ? id : "", admitUntil: until }`. Use `client`, not a fresh `deserializeAttachment()`, so the token bucket update of this message is kept. The worker computes no admit end in any other way.
  - `{"type":"drop","phone":id}`: when `this.phone()` exists and its attachment's `phone === id`, call `closeClient(live, CLOSE.dropped)`. `left()` then sends `phone-left`, as it does today.
- In `fetch`, for a phone: let `live = this.phone()`. Let `d = this.desktop()`. The connection is admitted when `d`'s attachment has `admit === phoneId` and `admitUntil > Date.now()`. Refuse with `CLOSE.anotherPhone` only when `live` has another id and the connection is not admitted. After `acceptWebSocket`, close the old phone with `CLOSE.replaced` when its id is the same, else with `CLOSE.anotherPhone`. Use `closeClient` for both: `left()` sends no `phone-left` because the new socket is already in the room.
- `phone-joined` stays `{"type":"phone-joined"}`. `ready` becomes `{"type":"ready","phone":<bool>,"version":2}`.
- Desktop text still counts toward the rate limit.

Why 4403 for the replaced phone: the phone core treats 4409 as final ("replaced by this same phone") and 4403 as "in use elsewhere" with the normal backoff (`RELAY_CLOSE_RULES` in `connection.rs`). The core needs no new rule for 4410: it reconnects with backoff, the room is free, and its next handshake is refused, so it goes to `revoked`.

### 3. Relay docs (`apps/relay/README.md`)

- Protocol section: document `admit`, `drop`, `version` in `ready`, and the derived phone id. Replace the sentence "A phone holds the room while its app is connected, so the old phone's app must be closed or revoked before a new phone can pair." with the handover rule. Phone close rules: add "4410: reconnect with backoff; the next handshake tells the phone whether it was revoked".
- Limits table: a row `` | `ADMIT_MAX_MS` | 300000 | Longest time one admit lasts | ``.
- Close codes table: a row `` | 4410 | `dropped` | The desktop dropped this phone (Revoke) | ``.
- The readme test already demands one row for each number and close code in `limits.ts`.

### 4. Smoke script (`apps/relay/scripts/smoke.mjs`)

The script runs these steps in order and prints each line after its step passes. Any failed step prints `RELAY_SMOKE_FAILED <message>` and exits 1.

```text
desktop ready              ready is {"type":"ready","phone":false,"version":2}
idle <n> s
phone got online           phone P (random id) joins; desktop gets phone-joined
phone -> desktop ok
desktop -> phone ok
phone replaced             P connects again: old socket 4409; desktop gets phone-joined
other phone refused        phone Q (another random id) is closed with 4403; P stays open
admitted phone took over   desktop admits N (ms 60000); N joins; P closed with 4403;
                           desktop gets phone-joined; desktop's next frame reaches N
phone dropped              desktop drops N; N closed with 4410 dropped; desktop gets phone-left
phone got offline          P joins again; desktop closes; P gets desktop offline
RELAY_SMOKE_OK
```

The existing deploy test runs this script against the local runtime, so it proves the script passes against the new relay code.

### 5. The deployed-run check (criterion 6)

A check must not deploy and must need no human. The check is a new test in `apps/relay/test/deploy.test.mjs`, named `the deployed run records a live handover smoke run of the current bundle`:

1. Build the bundle with `pnpm relay:deploy --dry-run --outdir <temp>` and an empty `HOME`, as the existing deploy test does. Move that build into a shared helper in the same file and call it from both tests.
2. Hash `<temp>/worker.js` with SHA-256.
3. In the README's `## Deployed run` section, the last 64-character lowercase hex string must equal that hash.
4. After that hash, find the first code block holding `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me`. The next code block must hold the lines `phone replaced`, `other phone refused`, `admitted phone took over` and `phone dropped` in this order, no `RELAY_SMOKE_FAILED`, and end with `RELAY_SMOKE_OK`.

The bundle is deterministic. Two dry runs from different folders gave the same SHA-256, and it equals the hash recorded in the README on 2026-12-15 (spike 1). So the check fails when the relay code changes and nobody redeployed and recorded a new run. It passes only after the implementer deploys and records the run (Decision 10).

### 6. Old relay for tests (`apps/relay/test/wrangler-dev.mjs`)

The relay without handover support is the code of commit `72412d28` ("relay: answer a client's close so it ends in ms with 1000"), the last commit that changed `apps/relay/src` before this change. It is the code the hosted relay ran before this change (bundle hash `37217ef0...`). A byte-for-byte copy of that commit's `apps/relay/src/` and `apps/relay/wrangler.jsonc` lives in `apps/relay/test/fixtures/relay-without-handover/`, so the test needs no git history and no network (review fix round 1: CI's one-commit checkout has no `72412d28`). `startRelay` gets an option `dir`: the folder `wrangler dev` runs in, default the real relay folder. `wrangler-dev.mjs` exports `RELAY_WITHOUT_HANDOVER_DIR`, and the desktop helper re-exports it as `RELAY_WITHOUT_HANDOVER`.

### 7. Bridge (`crates/pi-remote-node`)

`io.rs`:

- `PhoneRecord` gets `#[serde(default, skip_serializing_if = "Option::is_none")] pub relay_id: Option<String>`.
- `RelayStatus` gets `Outdated` (`"outdated"`): signed in to a relay whose `ready` has no `version`.
- Regenerate `generated/pi-remote-node.ts` with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-node --test generated`.

`bridge.rs`:

- New field `admit: Option<(String, u64)>`: the phone id and the clock time (ms) when the secret expires.
- New helper `send_admit(&self, phone: &str, ms: u64, out)` pushes `SendText` with `serde_json::json!({"type":"admit","phone":phone,"ms":ms})` on the current connection. New helper `send_drop(&self, phone: &str, out)` does the same for `{"type":"drop","phone":phone}`.
- `CreatePairing`: after `add_pairing`, set `admit = Some((secret.phone_id(), now + ttl))`. When `self.authed`, call `send_admit(id, ttl)`.
- `ready`: report `Connected` when `value["version"]` is a number, else `Outdated`. Then, when `admit` is set and its expiry is later than now, call `send_admit(id, expiry - now)`. When it has expired, set `admit = None`.
- `on_binary`, when `accepted.paired`: pass `accepted.phone_id` to `await_confirmation`, which stores it as `relay_id` in the awaiting record. When it equals the admit's id, call `send_admit(id, 0)` and set `admit = None`. `confirm` moves the record with its `relay_id` to `phone`, as it does today.
- `revoke`: before it clears the records, take the `relay_id` of the phone or awaiting record whose key matches. When there is one and `self.authed`, call `send_drop`. Then run the existing revoke. So `drop` comes before the `Close` of the reconnect.
- The bridge sends `admit` and `drop` to every relay. An old relay ignores them. This keeps the code free of a version branch.

### 7a. The admit lasts while the secret is valid and unused (user decision, 2026-12-15)

The admit follows the pairing secret, not the QR panel. It starts when main creates the pairing. It ends when a phone uses the secret (the bridge sends `admit` with `ms` 0) or when the secret expires (at most 5 minutes; the relay then ignores the admit by itself). Closing the QR panel by hand does not end it, because closing the panel does not cancel the secret today (TASK-360.6). This change does not alter the Settings pairing behaviour from TASK-360.6. Cancelling the secret, and with it the admit, when the panel closes is a separate backlog task, not part of this change.

### 8. Desktop main and renderer

- `apps/desktop/contracts/desktop-state.ts`: `PhoneAccessStatus` gets `"outdated"`.
- `remote-bridge-owner.ts`: `RELAY_STATUS_TO_PHONE_ACCESS` maps `outdated` to `"outdated"`.
- `settings-phone-section.tsx`: `PHONE_ACCESS_STATUS_KEYS` gets `outdated`, and `PHONE_BLOCK_STATUSES` includes `"outdated"`, so pairing still shows.
- `en.ts`: `"settings.general.phoneAccess.status.outdated": "Relay out of date. A new phone can pair only while no other phone is connected."`. `zh-CN.ts`: `"中继版本过旧。只有在没有其他手机连接时才能配对新手机。"`.
- `remote-phones-file.ts` needs no change: `decodeRecord` keeps unknown fields, so `relay_id` round-trips. The file stays version 1, and files without `relay_id` still read.

### 9. Phone core (`crates/pi-remote-core`)

- `Event::Pair { code: String, name: Option<String> }`.
- `PendingPairing` gets `name: Option<String>`. `phone_id` becomes `String`, set in `start_pairing` to `payload.secret.phone_id()`.
- `Event::PhoneKey` connects at once. Remove `Event::PhoneId` and its 16-byte `RandomOperation`.
- `Target` gets `name: Option<String>`: the pending name while pairing, `None` with stored credentials. `on_seed` calls `initiate_with_name(..., target.secret.as_ref(), target.name.as_deref(), seed)`.
- `Credentials` is unchanged; it saves the derived id, as it saved the random one.
- Update every `Event::Pair { code }` in the tests (`tests/pairing.rs` and `tests/common/mod.rs`) with `name: None`. Write the new test `the_device_name_reaches_the_desktop_at_pairing` in `tests/pairing.rs`. In `tests/common/mod.rs`, `FakeDesktop` gets `pub name: Option<String>`, which `answer` sets from `accepted.name`, so the test can read it. Run the `typegen` test (`--features facet_typegen`) and `node scripts/check-remote-core-portable.mjs`.

### 10. Rust test phone (`crates/pi-remote-node/examples/test_phone.rs`)

- `--phone-id` becomes optional. Without it, the id is `payload.secret.phone_id()`.
- A close frame prints `PHONE_FAIL relay closed <code> <reason>`, with `u16::from(frame.code)` and the reason text, for example `PHONE_FAIL relay closed 4410 dropped`. A close with no frame prints `PHONE_FAIL relay closed`. Update the usage comment.
- In `apps/desktop/tests/helpers/remote-bridge.ts`, `TestPhoneIdentity.phoneId` becomes optional, `newTestPhoneIdentity({ derived: true })` returns no `phoneId`, and `startTestPhone` and `startInteractivePhone` pass `--phone-id` only when it is set.

### 11. Deploy (done by the implementer through the Cloudflare MCP tools)

1. Build: `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle`, with no login. Hash `worker.js` with `shasum -a 256`.
2. Upload a new version of the Worker script `pi-relay` through the Cloudflare API (Cloudflare MCP tools), as the README's earlier update did: module `worker.js` as the main module, `compatibility_date` `2026-12-01`, the binding `ROOM` (Durable Object namespace, class `Room`), and no migration, because `v1` is applied. Do not touch the custom domain, `workers.dev` or preview URLs.
3. Run `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20`. It must print `RELAY_SMOKE_OK`.
4. Add an update to `## Deployed run`: the date, the hash, the steps, the command and its full output.
5. If relay code changes after this (for example in review), repeat steps 1 to 4. The check in Decision 5 fails until then.

Never run `wrangler login` or `wrangler deploy` against the account.

## Rollout and compatibility

1. **Relay first.** An old desktop never sends `admit` or `drop`. It reads only `type` from relay text (`on_text` in `bridge.rs` at the base commit matches `value["type"]` and nothing else), so the new `version` and `phone` fields change nothing for it. It gets the old behaviour, as the first relay scenario checks.
2. **Desktop second.** On an old relay it shows "Relay out of date" and pairs while the room is free. Its `admit` and `drop` are ignored there.
3. **Phone core last.** No phone app has shipped. An older core with a random id still pairs while the room is free, on any relay. It cannot take over a room, and a `drop` with the derived id does not match it, so Revoke falls back to the bridge's own revoke.
4. **Saved phones.** Records saved before this change have no `relay_id`. Revoke sends no `drop` for them.

## Spikes (all run outside the worktree on 2026-12-15)

1. **Bundle hash.** `wrangler deploy --dry-run --outdir` (wrangler 4.173.1) ran twice on a copy of `apps/relay` in `/tmp`. Both `worker.js` files had SHA-256 `37217ef03eea3d59534de84ec0b7d822a2186630fb01026043b5899d5de9440d`, the hash the README recorded for the 2026-12-15 deploy, which was built in another folder. The bundle does not depend on the folder or the time.
2. **Relay admit and drop.** A copy of the relay with Decision 2 ran under `wrangler dev`. Results: `ready` was `{"type":"ready","phone":false,"version":2}` and `phone-joined` carried the id (this change leaves the id out). A phone's own `admit` text let no one in (4403). **An admit with `ms` 1000 refused its phone with 4403 after 1500 ms: an expired admit no longer evicts** (the open question in the backlog notes). An admit with `ms` 10000000 worked (capped). The admitted phone replaced phone A, which got 4403. The desktop got `phone-joined` and no `phone-left`. A could not come back (4403). `drop` of another id did nothing. `drop` of the live id gave 4410 `dropped` and `phone-left`. An admit with `ms` 0 admitted no one. No file under `v3/do/` held any of the three phone ids.
3. **Old relay from git.** `git archive 72412d28 apps/relay/wrangler.jsonc apps/relay/src` extracted into `/tmp` ran under `wrangler dev` (absolute path to the binary, no `node_modules` in that folder). It sent `{"type":"ready","phone":false}` with no `version`, ignored an `admit`, and sent `{"type":"phone-joined"}` with no id.
4. **Phone id.** Rust with `sha2 = "=0.11.3"` and Node's `crypto` gave the same ids for the known values in Decision 1.
5. **Earlier spikes (TASK-360.6 designer, in the backlog notes):** the admit in the socket attachment is not in `v3/do/`, but it shows in miniflare's local trace store (`v3/observability/`), which records request URLs. So the storage check stays scoped to `v3/do/`. An old `Hello` type parses a `Hello` with `name`.
6. **Cap as a pure function.** A copy of `limits.ts` with `admitExpiry` was imported by a `node --test` file in `/tmp`. The test of 301000, 300999 and 0 passed. With the `Math.min` removed it failed. `Object.entries` on the module listed only the numbers under the number check, so the readme test is not affected.

## Review bar

The checks prove:

- Relay, in the local Workers runtime: admit, handover with 4403 for the old phone, refusal of every other id, a phone's admit being ignored, admit expiry and `ms` 0, the 300000 ms cap through `admitExpiry`, drop with 4410 and `phone-left`, drop of another id doing nothing, `version` in `ready`, the old behaviour for a desktop that never admits, and that nothing about phones or admits is stored under `v3/do/`.
- Phone core logic, with a fake desktop: the derived id against a fixed value, the same id after a relaunch and after a new pairing, and the name in `Hello` at pairing and not on a reconnect. That the Allow dialog shows `Hello.name` is already proven by the TASK-360.6 scenarios with the Rust test phone.
- Bridge logic, with a fake clock: the admit message and its `ms`, the resend after a reconnect, the clear after use, the saved `relay_id`, the drop on Revoke before the close, and no drop for an old record.
- On the real Electron app, with a local relay and the Rust test phone: a random-id phone pairs on a free room, a derived-id phone takes over from a connected phone, Revoke closes the phone's socket with 4410 within 5 seconds, and an old relay (commit `72412d28`) shows "Relay out of date" and still pairs.
- Deploy record: the README's last recorded run names the SHA-256 of the current bundle and has the handover steps and `RELAY_SMOKE_OK`.

The checks leave out (accepted risks):

- **The live hosted relay itself.** The check reads the recorded run; it does not reach `wss://pi-relay.kirsteins.me`. A faked record would pass. The implementer runs the live smoke by hand as part of Decision 11.
- **That the worker calls `admitExpiry`.** The cap is proven on the function (scenario 3). The runtime part of scenario 3 proves the worker ends an admit on time, but not that it uses this function for it. Decision 2 says it must, and review reads it.
- **Hibernation.** The tests do not force a Durable Object to hibernate. The admit lives in the socket attachment, which the Hibernation API documents as kept.
- **A real old desktop build against the new relay.** The relay test uses a desktop client that never admits. That the old bridge ignores the new fields rests on reading its code (Rollout 1).
- **A real iPhone and Swift shell.** The core is tested through its Rust test shell.
- **How the new status text looks, and the zh-CN text.**

## Left out

- **Cancelling the secret and the admit when the user closes the QR panel by hand.** User decision, 2026-12-15: the admit lasts while the secret is valid and unused (Decision 7a), and the Settings pairing behaviour from TASK-360.6 stays as it is. Cancelling the secret on panel close is handled as its own backlog task.
- **A core rule for 4410.** The core reconnects with backoff and learns from the refused handshake that it was revoked. Nothing else is needed.
- **Dropping the old phone when Allow replaces it.** By then the new phone already holds the room, and the old phone cannot come back (4403).
- **Skipping `admit` and `drop` on an old relay.** They are harmless there, and a version branch adds code.
- **The phone id in `phone-joined`.** The backlog notes proposed it, but nothing in this task reads it: the bridge uses the id derived from the secret. So the relay does not add it, and `phone-joined` stays `{"type":"phone-joined"}`.
- **A separate protocol unit test of the id function.** The core scenario checks the fixed values, and the Electron scenario checks the bridge and the test phone agree.

## Size

12 scenarios: 6 in `relay` (one existing scenario with one clause added), 3 in `remote-client-core` (2 changed, 1 new), 1 in `desktop-remote-bridge`, 2 in `desktop-phone-pairing`. Not over 12, so one change.

## Risks

- **Existing relay tests compare whole JSON objects.** `pair()` in `relay.test.mjs` and the smoke script expect `ready` without `version`. They must be updated to the new shape. Bridge tests that feed `ready` without `version` will see `Outdated` instead of `Connected`; their fixtures (`Rig::sign_in` and the texts in each test) must send `"version":2`.
- **The deploy happens before merge.** The relay change is backward compatible (Rollout 1), so the hosted relay can run it before the desktop ships. If review changes relay code, the relay must be redeployed and the run recorded again (Decision 11, step 5).
- **The old-relay test needs git history.** Commit `72412d28` must be reachable. It is in the history of `jk`.

## Review fix round 1

The decision-complete fix plan is in `tasks.md`, section `Review fix round 1` (tasks R1.1 to R1.5). All four findings are accepted.

- **Finding 1 (old relay needs git history):** the old relay code is vendored as a frozen copy in `apps/relay/test/fixtures/relay-without-handover/` (Decision 6). I picked this over fetching the commit when it is missing. The copy works in a one-commit clone, a tarball or offline, and needs no remote that allows fetching by SHA. It costs three frozen files and one ignore line each for eslint and prettier.
- **Finding 2 (expiry never seen working first):** the relay scenario now admits C for 1000 ms and sees C take over before it admits D for 1000 ms and sees D refused after 1500 ms.
- **Finding 3 (used admit could come back):** the bridge scenario now checks that the `ready` after the revoke's reconnect, inside the secret's lifetime, sends no `admit`.
- **Finding 4 (section read through EOF):** the deploy check reads only up to the next `## ` heading. A new regression test proves it. The scenario text is unchanged.
