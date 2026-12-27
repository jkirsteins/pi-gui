## Context

The relay (`apps/relay/src/worker.ts`) keeps one SQLite row per room in the table `phone` (`id` = 1, `phone`, `key`, `public_key`, `counter`). The desktop's `drop` deletes it (`control`, the `drop` branch). `ready` is `{"type":"ready","phone":<bool>,"version":2}` (`authenticate`). Text from a proven phone is ignored today (`webSocketMessage` calls `control` only for the desktop).

The desktop bridge (`crates/pi-remote-node/src/bridge.rs`) saves `SavedPhones`: a paired `phone` and an `awaiting` phone, each a `PhoneRecord` with an optional `relay_id`. The bridge sets `relay_id` from `accepted.phone_id` in `await_confirmation`. That id is `PairingSecret::phone_id()`, so it is the id the phone uses in its relay URL (`crates/pi-remote-core` builds the URL from the same function, and so does `examples/test_phone.rs`). Records saved before relay ids existed have `relay_id: None`. `revoke` sends `drop`, revokes the registry entry and clears the record. Pushes and badges go out only for `saved.phone` and its `push_token` (`BridgeInput::Push`, `badge_due`).

The phone core's `Unpair` event comes from the change `ios-glass-ui-and-settings` (pull request #260, branch of worktree `can-we-add-some-pi-4eceaa`, commit `e4261bf96`). It is not in `jk` yet. Its `unpair()` in `connection.rs` ends with `self.close_socket().and(delete)`.

## Goals / Non-Goals

**Goals:** the confirmed understanding and the brief's decisions. Unpair on the phone reaches the relay. The relay reports the phone it knows. The desktop forgets a phone the relay does not know. A row expires after 30 days with no phone activity.

**Non-Goals:**

- An end-to-end encrypted "unpaired" message. The user chose the relay report instead.
- Pending unpair state on the phone. A phone that unpairs with no network unpairs locally, and the 30-day expiry covers it.
- The phone's Settings UI and the rest of `Unpair`. Manual Revoke. Several paired devices (TASK-360.29).
- A `known` message when a new phone's attestation replaces the row. The desktop learns of the new phone by its handshake right after. Sending `known` there would forget the paired phone before the user answers "Allow this phone?", which breaks the existing scenario "Allowing a new phone replaces the paired phone, and declining removes both".

## Decisions

### 1. Protocol

- `ready` becomes `{"type":"ready","phone":<bool>,"known":"<phone id>"|null,"version":2}`. `known` is the `phone` column of the row, or `null` when there is no row (or no table).
- The version stays 2. The desktop detects support by the presence of `known`, not by the version. `apps/relay/scripts/smoke.mjs` checks the hosted relay with a `deepEqual` on `ready`. It changes to `{ type: "ready", phone: false, known: null, version: 2 }`, so it fails against today's hosted relay and passes only once the new code is deployed (decision 8).
- Live message, relay to desktop: `{"type":"known","known":null}`. The relay sends it only when the phone's `unpair` or an expiry deletes the row. It never sends it for a desktop `drop`: the desktop asked for that, and the existing drop scenario expects only `phone-left`.
- Phone to relay, after its proof: `{"type":"unpair"}`.

### 2. Relay: `unpair`

- `webSocketMessage`: a string from a proven phone goes to a new `phoneControl(ws, client, text)`. It parses JSON and acts only on `type` `"unpair"`; anything else does nothing, as today.
- `phoneControl` for `unpair`: when the row exists and `row.phone === client.phone` and `row.key === client.device`, it calls `forgetRow(row)` (below) and sends the desktop `{"type":"known","known":null}`. Then, in every case, it closes the socket with `CLOSE.dropped` (4410). `closeClient` then sends `phone-left`.
- New `forgetRow(row)`: `this.buckets.delete(row.key)`, `DELETE FROM phone WHERE id = 1` and `DELETE FROM seen WHERE id = 1`. `drop` uses it too, when its id is the row's phone.

### 3. Relay: the seen time and expiry

- The seen time lives in its own table, not in a column of `phone`: `CREATE TABLE IF NOT EXISTS seen (id INTEGER PRIMARY KEY CHECK (id = 1), phone TEXT NOT NULL, at INTEGER NOT NULL)`. `ensureTable` creates both tables. The `phone` table and every statement on it stay as they are.
- Why not a `seen_at` column: the code deployed today inserts with `INSERT OR REPLACE INTO phone VALUES (1, ?, ?, ?, 0)`. After an `ALTER TABLE` adds a sixth column, that statement fails with `table phone has 6 columns but 5 values were supplied` (spike 5). A rollback to today's code would then break every new pairing in each room the new code had woken. A separate table keeps a rollback safe: today's code never reads or writes `seen`.
- New `touch(phone)`: `INSERT OR REPLACE INTO seen VALUES (1, ?, ?)` with the phone id and now. It runs after an accepted attestation, after an accepted assertion (real and development paths), and in `left(ws)` when the client is a proven phone and the `phone` row's id is its id. A phone that stays connected for weeks is thus seen when it leaves.
- New `seenAt(row)`: reads `seen`. When there is no `seen` row, or it names another phone than `row.phone`, it calls `touch(row.phone)` and returns now. So a row stored before this change, or a pairing made by today's code during a rollback, gets a full idle time from its first wake. No migration step is needed.
- New `expire()`: when the table exists, it reads the row. When `seenAt(row) + idleMs() < Date.now()` and no proven phone socket has `phone === row.phone`, it calls `forgetRow(row)` and sends the authenticated desktop, if any, `{"type":"known","known":null}`. `fetch` calls it right after `sweep()`. `control` calls it first, for every desktop text, so a desktop that stays connected stops pushing to an expired phone at its next push or badge.
- `idleMs()`: `PHONE_IDLE_MS` from `limits.ts` (2592000000). In development mode, when `this.vars.PHONE_IDLE_MS` parses as a positive whole number, it uses that. `RelayVars` gains `PHONE_IDLE_MS?: string`. This is the same rule as `APP_ATTEST_TEST_ROOT`. The README's Limits table gets the row, which `readme.test.mjs` already demands for every number in `limits.ts`.
- `expire()` in `fetch` runs before the new socket is accepted, so a desktop that connects gets `ready` with `"known":null` for an expired row. A phone that connects makes the relay delete the row first, and its assertion then gets 4447 `not paired`.

### 4. Desktop bridge

- `on_text`: in the `ready` branch, after the existing work, when `value.get("known")` is `Some`, call `self.forget_unknown(value["known"].as_str(), out)`. A new branch `Some("known")` does the same when `value.get("known")` is `Some`.
- New `fn forget_unknown(&mut self, known: Option<&str>, out: &mut Vec<BridgeOutput>)`. When `known` is `Some(id)` and the paired or the awaiting record has `relay_id == Some(id)`, it returns. Otherwise it takes every record that has a `relay_id` out of its slot, revokes those keys in the registry, clears `done`, and calls `drop_session` when one of them has the session. The handler's end emits `Saved`.
- It does not call `revoke`: no `drop` (the relay already deleted its row) and no reconnect (that would close the desktop socket that holds a pairing phone's admit). `drop_session` only ends the session; the relay socket stays.
- Records with `relay_id: None` stay, because the bridge cannot tell which relay id they use.
- After the forget `saved.phone` is `None`, so `Push` and `badge_due` send nothing. No other push change is needed.

### 5. Phone core

- `connection.rs` gains `relay_proven: bool`. `connect()` sets it to false. The `presence` branch of `on_socket` sets it to true. The `Closed` branch sets it to false.
- `unpair()` (from `ios-glass-ui-and-settings`), in the paired branch: before `self.close_socket()`, when `self.live && self.relay_proven`, build `self.send_text(r#"{"type":"unpair"}"#.into())`. The result becomes `send.then(close).and(delete)`. `Command::then` (crux_core 0.20.0) runs the close after the send, so the shell gets `SendText` before `Close`.
- The iOS shell (`apps/ios/Pi/Shell/Sockets.swift`) runs `task.send(.string)` and then `task.cancel(with: .normalClosure)` on the main actor. Spike 1 shows that URLSession delivers the text before the close. No shell change.

### 6. Ordering with `ios-glass-ui-and-settings`

This change waits for that one. The relay, the bridge, the test phone and the desktop e2e tests do not need it, so they come first in `tasks.md`. The core task comes last. Before it, the implementer merges `jk` into this branch. If pull request #260 is not merged into `jk` by then, the implementer stops and reports to the lead. The implementer never merges the other branch directly. The core change only adds a send before the close in `unpair()`, so it does not conflict with the other change's code.

### 7. Test phone

`crates/pi-remote-node/examples/test_phone.rs` gains `--unpair`. With it, the phone proves itself as usual, and on the first `presence` it sends the text `{"type":"unpair"}` and does no handshake. The relay's close then prints `PHONE_FAIL relay closed 4410 dropped` through the existing close path. `startTestPhone` in `apps/desktop/tests/helpers/remote-bridge.ts` gains an `unpair?: boolean` option that adds the flag.

### 8. Deploy to the hosted relay, compatibility and rollback

- The user put the deploy in this change's scope. It happens from this branch after the relay scenarios pass and before the pull request merges, because the scenario "The hosted relay's ready for a new room carries known null" is in the pull request gate.
- How: as every earlier update in the README's `## Deployed run` did, and as the existing `relay` requirement "The README records a production-mode live run" demands. Build the bundle with `pnpm relay:deploy --dry-run --outdir /tmp/pi-relay-bundle` and upload `worker.js` as a script update through the Cloudflare API with the Cloudflare MCP tools. Keep the one `ROOM` binding, no vars, no migration (`v1` is applied; the `seen` table is SQL inside the existing class) and `keep_bindings: ["secret_text"]`, so the three APNs secrets stay. Read back the bindings, that `workers.dev` and preview URLs are off, and that the custom domain was not touched. Never `wrangler login` or `wrangler deploy`.
- Sign-in: the Cloudflare MCP connection is signed in as the user's account (`whoami` answered). `wrangler` is not signed in on this machine (`wrangler whoami`: "Not logged in. Your auth token has expired"), and the deploy does not need it. The smoke script needs no credentials: it makes a random room key.
- Record: a new "Update" paragraph in `## Deployed run` with the date, the bundle's SHA-256, the steps, and the smoke output of `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 20 --push`. This also makes the existing check "the deployed run records a live smoke run of the current bundle in production mode" pass again. It fails on `jk` today: the dry run of commit `2ff369654` gives `6ff45f4ca97d09547f7fb492da3949c9d3b5dbcd02b41208cff72b331abd9037`, and the README's last hash is `777af99bb80581844dcfe70bb2bb4e6690f40dc8c13e23bf6f499a82dd7ec013`.
- What the hosted check can prove: a production relay accepts only real App Attest proofs, so the smoke cannot make a proven phone and cannot try `unpair`, a known phone id or the expiry there. It proves that the new code runs (`known: null` in `ready`) and that the old refusals still hold. The local scenarios prove the rest.

Compatibility with what is shipped today:

- Shipped desktops: the bridge reads only `value["version"].is_number()` from `ready` and matches message types with a `_ => {}` arm (`on_text` in `bridge.rs`). So the extra `known` field and the `known` message change nothing, and the version stays 2, so the status stays "Connected to relay".
- Shipped phone cores: the relay sends a phone nothing new. A proven phone's text was ignored before; now only `{"type":"unpair"}` acts, which no shipped core sends.
- Stored rows: the `phone` table is not changed, so no row is lost or rewritten. A room's `seen` row appears at its first wake, so the earliest expiry is 30 days after the deploy.

Rollback:

- Today the hosted Worker `pi-relay` runs version 12, id `014ac6b1-df7c-4c24-a7ac-025bd81c1230` (uploaded 2026-12-24). To roll back, create a deployment of that version at 100% through the Cloudflare API (`POST /accounts/<account>/workers/scripts/pi-relay/deployments`, strategy `percentage`). The README update records this id.
- After a rollback the `seen` rows stay and are ignored. Rows that an `unpair` or an expiry deleted stay deleted; those phones must pair again. The scenario "The relay before this change and the new relay share a room's storage both ways" proves that today's code still attests and asserts on storage the new code wrote, and that the new code then treats the stale `seen` row as seen now.

## Spikes

1. **URLSession sends a text before an immediate close.** `/tmp/unpair-spike`: a Node `ws` server on 127.0.0.1 counts `unpair` texts. A compiled Swift client opens 50 `URLSessionWebSocketTask`s; on open, on the main queue, each calls `send(.string("unpair"))` and then `cancel(with: .normalClosure, reason: nil)`, as `Sockets.swift` does. Three runs: `conns=150 got=150`. Every text arrived. This ran on macOS over loopback, not on an iPhone over a real network (see the Review bar).
2. **A Durable Object's SQLite can add a column to an existing table (not used, see spike 5).** `/tmp/do-alter-spike`, `wrangler dev` 4.173.1 with persisted state: the old `CREATE TABLE phone (...)` and one row; then a second request. `SELECT name FROM pragma_table_info('phone')` gave `["id","phone","key","public_key","counter"]`. `SELECT seen_at` threw `no such column: seen_at`. `ALTER TABLE phone ADD COLUMN seen_at INTEGER` worked, the old row kept its values, and `UPDATE ... WHERE seen_at IS NULL` set it. A third request saw the column.
3. **The test phone and the phone core use the derived relay id.** Read: `test_phone.rs` line 101 and `pi-remote-core/src/app.rs` line 999 both use `payload.secret.phone_id()`, which is the id the bridge saves as `relay_id`. So the e2e phones' saved `relay_id` equals their relay row's `phone`. (The spec text "a random relay id" in one existing scenario is out of date; the test phone has no such option.)

4. **Stopping `wrangler dev` runs no close handler.** `/tmp/do-close-spike`: a Durable Object writes a row on open and in `webSocketClose` and `webSocketError`. A `ws` client connected, and `wrangler dev` got SIGTERM while the socket was open (the client saw 1006). After a restart on the same folder the table held only the `open` row. So a phone still connected when the runtime stops keeps the seen time of its assertion, and the storage scenario can check the assertion refresh apart from the leave refresh.
5. **A sixth column breaks today's insert.** `sqlite3 :memory:` with today's `CREATE TABLE phone`, then `ALTER TABLE phone ADD COLUMN seen_at INTEGER`, then today's `INSERT OR REPLACE INTO phone VALUES (1, 'p', 'k', NULL, 0)`: `table phone has 6 columns but 5 values were supplied`. So the seen time goes into its own table (decision 3).
6. **The hosted relay today.** A desktop connected to `wss://pi-relay.kirsteins.me` with a random room key got `{"type":"ready","phone":false,"version":2}`. So the new smoke check fails against it. Read-only Cloudflare API calls: the latest deployment (2026-12-24) runs version 12, `014ac6b1-df7c-4c24-a7ac-025bd81c1230`, at 100%.

## Risks / Trade-offs

- [Deploy before merge] The hosted relay runs this branch's code before review ends. -> It is backward compatible with shipped desktops and phones (decision 8), and the rollback is one deployment of version 12.
- [The hosted check needs the network] The scenario's check fails when `pi-relay.kirsteins.me` cannot be reached. -> Accepted: it checks the hosted relay by design.
- [Desktop with a saved phone and no relay id] It is never forgotten by this rule. -> Manual Revoke still works. Such records come only from a bridge older than relay ids.
- [Phone unpaired with no network] The desktop keeps it for up to 30 days, and may push to its token in that time. -> Accepted by the user.
- [A connected desktop and no wake for days] Expiry runs on connects and desktop texts. A desktop that sends no text for 30 days also sends no push, so nothing is lost.
- [Race at pairing] A desktop that reconnects after a new phone attested and before its handshake reaches the desktop gets `known` with the new id. It then forgets the old paired phone before "Allow this phone?". The relay has already replaced that phone's key, so it is cut off either way.

## Review bar

The scenario checks prove:

- The relay protocol on a local `wrangler dev` relay: `known` in `ready`, the `unpair` text and its 4410 close, the live `known` message, the deletion of the row, the `seen` table, the idle expiry on connect with a short development idle time, no expiry for a connected phone, a refresh when the phone leaves, storage shared both ways with today's relay code (a row it stored, and a rollback after the new code ran), and an accepted assertion setting the seen time on its own.
- The hosted relay runs the new code in production mode and keeps its refusals, by the live smoke run.
- The bridge logic: which saved phones it forgets or keeps for each kind of report, and that no push or badge text goes out after a forget.
- The desktop end to end with the Rust test phone: Settings and `remote-phones.json` after an unpair while connected and while offline.
- The core: the order of the `unpair` text and the `Close`, and no text on an unproven or closed socket.

They leave out, as accepted risks:

- The iOS shell sending the text before the close on a real iPhone and network. Only spike 1 (macOS, loopback) covers it.
- The expiry at the real 30 days, and expiry triggered by a desktop text. Only the constant's value and the connect path are checked.
- Settings UI on the phone. On the hosted relay: `unpair`, a known phone id and expiry, which need a real App Attest proof.
